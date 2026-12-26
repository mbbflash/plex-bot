import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { assert } from './checks';
import type { SavedTables } from '../src/cloudflare/maintenance';
import { requestConsistencyReport } from '../src/domain/request-consistency-report';
import { planRequestIdBackfill } from '../src/domain/request-id-backfill';
import { accessStatus, isTelegramUserId } from '../src/domain/user-access';
import { tableNames, tableSchemas } from '../src/infrastructure/stored-tables';

const RESTORE_DAYS = 30;
const DAY_MS = 86_400_000;

const cells = (row: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value ?? '')]));

/** Ogni riga deve avere la propria chiave, altrimenti il database la rifiuterebbe a metà. */
export const checkedTables = (tables: SavedTables): SavedTables => {
  for (const name of tableNames) {
    const rows = tables[name];
    assert(Array.isArray(rows), `The copy has no ${name} table`);
    const ids = rows.map((row) => row[tableSchemas[name].key]);
    assert(ids.every(Boolean), `A ${name} row has no identity`);
    assert(new Set(ids).size === ids.length, `Two ${name} rows have the same identity`);
  }
  const people = tables.bot_users.map((row) => row.user_id.trim());
  assert(people.every(isTelegramUserId), 'A bot_users row has an invalid Telegram ID');
  assert(new Set(people).size === people.length, 'Two bot_users rows are the same person');
  return tables;
};

/** Assegna gli ID mancanti e rifiuta le righe ambigue, di cui stampa solo il numero. */
export const validatedPlan = (rows: Record<string, string>[]) => {
  const plan = planRequestIdBackfill(rows);
  const report = requestConsistencyReport(plan.rows);
  console.log(
    JSON.stringify({
      rows: rows.length,
      ...report,
      idCollisions: plan.collisions,
      missingReferences: plan.missingReferences,
    })
  );
  if (plan.collisions.length || report.invalidRows.length || report.collisions.length) {
    throw new Error('Historical requests require explicit reconciliation');
  }
  return plan.rows;
};

/**
 * Legge tutti i fogli senza modificarli. Un foglio di una versione precedente può non avere le
 * tabelle più recenti né gli ID delle richieste: le prime restano vuote, i secondi si calcolano.
 */
export const readSpreadsheet = async (doc: GoogleSpreadsheet): Promise<SavedTables> => {
  await doc.loadInfo();
  const tables = {} as SavedTables;
  for (const name of tableNames) {
    const sheet = name === 'requests' ? doc.sheetsById[0] : doc.sheetsByTitle[name];
    const rows = sheet ? (await sheet.getRows()).map((row) => cells(row.toObject())) : [];
    tables[name] = rows.filter((row) => Object.values(row).some(Boolean));
  }
  assert(tables.requests.length, 'The first worksheet has no requests');
  try {
    tables.requests = validatedPlan(tables.requests).map(cells);
  } catch {
    assert(false, 'Correct the rows listed above in the spreadsheet, then repeat');
  }
  return checkedTables(tables);
};

/** Righe del database diverse da quelle importate; le nuove aggiunte dal bot non contano. */
export const differences = (source: SavedTables, saved: SavedTables): string[] =>
  tableNames.filter((name) => {
    const { key } = tableSchemas[name];
    const found = new Map(saved[name].map((row) => [row[key], row]));
    return source[name].some((row) =>
      Object.entries(row).some(([field, value]) => (found.get(row[key])?.[field] ?? '') !== value)
    );
  });

/** Un punto stampato da un'operazione precedente, oppure data e ora del PC. */
export const restoreTarget = (value: string | undefined, now = Date.now()): number | string => {
  if (/^[\da-f]{8}(-[\da-f]{8}){2}-[\da-f]{32}$/.test(value ?? '')) {
    return value!;
  }
  assert(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value ?? ''),
    'Write the moment to go back to like 2026-12-31T18:30'
  );
  const time = new Date(value!).getTime();
  assert(
    time < now && time > now - RESTORE_DAYS * DAY_MS,
    `Choose a moment in the last ${RESTORE_DAYS} days`
  );
  return time;
};

/** Le righe di chi è stato rifiutato o escluso, per ID; si leggono come le legge il bot. */
export const blockedUsers = (tables: SavedTables): Map<string, Record<string, string>> =>
  new Map(
    tables.bot_users
      .filter(({ status }) => ['denied', 'revoked'].includes(accessStatus(status.trim())))
      .map((row) => [row.user_id.trim(), row])
  );

/** Importare dati più vecchi non deve ridare l'accesso a chi nel frattempo è stato escluso. */
export const keepBlocks = (
  source: SavedTables,
  current: SavedTables
): { tables: SavedTables; kept: number } => {
  const blocked = blockedUsers(current);
  const kept = [...blocked.keys()].filter((id) => !blockedUsers(source).has(id));
  const others = source.bot_users.filter((row) => !kept.includes(row.user_id.trim()));
  return {
    tables: { ...source, bot_users: [...others, ...kept.map((id) => blocked.get(id)!)] },
    kept: kept.length,
  };
};
