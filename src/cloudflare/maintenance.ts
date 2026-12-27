import type { DurableObjectState } from 'cloudflare:workers';
import { BotDatabase, type SqlDatabase } from '../infrastructure/bot-database';
import { tableNames, tableSchemas, type TableName } from '../infrastructure/stored-tables';

export const maintenancePath = '/maintenance';

export type SavedTables = Record<TableName, Record<string, string>[]>;
export type MaintenanceRequest =
  | { action: 'status' }
  | { action: 'export' }
  /** Aggiorna subito il report su Google Sheets. */
  | { action: 'copy' }
  /** Manda subito un backup cifrato allo script Google. */
  | { action: 'backup' }
  | { action: 'import'; tables: SavedTables; replace?: boolean }
  /** Un orario in millisecondi, oppure il punto restituito da un'operazione precedente. */
  | { action: 'restore'; to: number | string };
export interface MaintenanceReport {
  ok: boolean;
  problem?: string;
  /** Giurisdizione dichiarata da Cloudflare: deve essere `eu`. */
  jurisdiction?: string;
  /** Pubblicato ma fermo, perché un altro server risponde ancora al suo posto. */
  asleep?: boolean;
  rows?: Record<string, number>;
  tables?: SavedTables;
  /** Punto da passare a `restore` per annullare l'operazione. */
  undo?: string;
}
export interface MaintenanceResult {
  report: MaintenanceReport;
  restart: boolean;
}

const keep = (report: MaintenanceReport): MaintenanceResult => ({ report, restart: false });

export const savedTables = async (database: BotDatabase): Promise<SavedTables> =>
  Object.fromEntries(
    await Promise.all(
      tableNames.map(async (name) => [name, (await database.read(name)).map(({ data }) => data)])
    )
  ) as SavedTables;

const counts = (tables: SavedTables) =>
  Object.fromEntries(tableNames.map((name) => [name, tables[name].length]));

/** Scrive direttamente: il documento in memoria del bot si ricarica con il riavvio che segue. */
const replaceTables = (sql: SqlDatabase, tables: SavedTables) => {
  sql.exec('DELETE FROM bot_rows');
  for (const name of tableNames) {
    for (const [index, data] of tables[name].entries()) {
      const id = data[tableSchemas[name].key];
      if (!id) {
        throw new Error(`Missing ${name} row identity`);
      }
      sql.exec(
        'INSERT INTO bot_rows (name, id, position, data) VALUES (?, ?, ?, ?)',
        name,
        id,
        index + 1,
        JSON.stringify(data)
      );
    }
  }
};

/** Copia, importazione e ripristino del database, richiesti dal comando eseguito sul PC. */
export const maintenance = async (
  ctx: Pick<DurableObjectState, 'id' | 'storage'>,
  request: Exclude<MaintenanceRequest, { action: 'copy' | 'backup' }>,
  prepare: (database: BotDatabase) => Promise<void>
): Promise<MaintenanceResult> => {
  const { storage } = ctx;
  const tables = await savedTables(new BotDatabase(storage.sql));
  if (request.action === 'import') {
    if (tables.requests.length && !request.replace) {
      return keep({ ok: false, problem: 'not-empty', rows: counts(tables) });
    }
    const undo = await storage.getCurrentBookmark();
    storage.transactionSync(() => replaceTables(storage.sql, request.tables));
    // Un foglio di una versione precedente non ha tutte le tabelle: qui nascono quelle mancanti.
    try {
      await prepare(new BotDatabase(storage.sql));
    } catch {
      await storage.onNextSessionRestoreBookmark(undo);
      return { report: { ok: false, problem: 'invalid-data' }, restart: true };
    }
    return { report: { ok: true, undo }, restart: true };
  }
  if (request.action === 'restore') {
    const bookmark =
      typeof request.to === 'number' ? await storage.getBookmarkForTime(request.to) : request.to;
    const undo = await storage.onNextSessionRestoreBookmark(bookmark);
    return { report: { ok: true, undo }, restart: true };
  }
  return keep({
    ok: true,
    jurisdiction: ctx.id.jurisdiction,
    rows: counts(tables),
    ...(request.action === 'export' && { tables }),
  });
};
