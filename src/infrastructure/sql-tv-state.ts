import type { BotDatabase } from './bot-database';
import type { TableRow } from './stored-tables';
import { validateCell } from '../domain/request-actions';
import { safeError } from '../domain/safe-error';
import { parseTvState, validateTvState, type TvState, type TvTable } from '../domain/tv-state';
import { compactNotificationEvents } from './notification-archive';
import { makeRoomForContexts } from './context-retention';

const assertTable = (table: TvTable, state: TvState) => {
  const expected =
    state.kind === 'follow'
      ? 'series_follows'
      : state.kind === 'issue'
        ? 'content_issues'
        : 'series_request_batches';
  if (table !== expected) {
    throw new Error('TV state stored in the wrong table');
  }
};
/** Una riga illeggibile resta dov'è e non ferma le altre; nei log compare una volta per istanza. */
const reported = new Set<string>();
const readState = (table: TvTable, row: TableRow): TvState | undefined => {
  const id = String(row.get('id'));
  try {
    const state = parseTvState(String(row.get('payload')));
    assertTable(table, state);
    if (state.id !== id) {
      throw new Error('Inconsistent TV row');
    }
    return state;
  } catch (error) {
    if (!reported.has(`${table}:${id}`)) {
      reported.add(`${table}:${id}`);
      console.error(`Unreadable row in ${table}`, safeError(error));
    }
    return undefined;
  }
};
export const listTvState = async (database: BotDatabase, table: TvTable): Promise<TvState[]> =>
  (await database.table(table).getRows())
    .map((row) => readState(table, row))
    .filter((state) => state !== undefined);
const contextsOf = (rows: TableRow[], user: string): TableRow[] =>
  rows.filter((row) => {
    const state = readState('series_request_batches', row);
    return state?.kind === 'context' && state.user === user;
  });

export const putTvState = async (database: BotDatabase, table: TvTable, state: TvState) => {
  validateTvState(state);
  assertTable(table, state);
  const rows = await database.table(table).getRows();
  const saved = rows.find((row) => row.get('id') === state.id);
  if (state.kind === 'follow' && !state.active) {
    // Chi smette di seguire non lascia righe: altrimenti il limite delle serie seguite non basta.
    await saved?.delete();
    return;
  }
  const prior = saved && parseTvState(String(saved.get('payload')));
  const prepared =
    state.kind === 'follow' || state.kind === 'issue'
      ? {
          ...state,
          events: await compactNotificationEvents(
            database,
            `${table}:${state.id}`,
            state.events,
            prior?.kind === 'follow' || prior?.kind === 'issue' ? prior.events : []
          ),
        }
      : state;
  const payload = validateCell(JSON.stringify(prepared));
  if (saved) {
    saved.assign({ payload });
    await saved.save();
    return;
  }
  if (state.kind === 'context') {
    await makeRoomForContexts(contextsOf(rows, state.user));
  }
  await database.table(table).addRow({ id: state.id, payload });
};
