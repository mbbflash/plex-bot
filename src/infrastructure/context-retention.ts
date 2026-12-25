import { contextDisposition } from '../domain/context-maintenance';
import type { BotDatabase } from './bot-database';
import type { TableRow } from './stored-tables';

/** Scelte aperte che una persona può avere insieme: oltre, la più vecchia lascia il posto. */
const MAX_CONTEXTS = 40;
/** Ogni riga tolta è una chiamata a Google per la copia: il resto passa al giro successivo. */
const MAX_EXPIRED = 20;

/** Dal fondo, così le righe ancora da togliere non cambiano posizione. */
const removeRows = async (rows: TableRow[]): Promise<void> => {
  for (const row of rows.toReversed()) {
    await row.delete();
  }
};

/** Fa spazio alle scelte nuove di una persona togliendo solo le sue più vecchie. */
export const makeRoomForContexts = async (owned: TableRow[], incoming = 1): Promise<void> => {
  const excess = owned.length + incoming - MAX_CONTEXTS;
  if (excess > 0) {
    await removeRows(owned.slice(0, excess));
  }
};

/** Una scelta scaduta non serve più a nessuno: senza questo passaggio le tabelle crescono sempre. */
export const removeExpiredContexts = async (database: BotDatabase, now: number): Promise<void> => {
  for (const table of ['season_contexts', 'series_request_batches'] as const) {
    const rows = await database.table(table).getRows();
    const expired = rows.filter(
      (row) => contextDisposition(table, row.toObject(), now) === 'archive-expired'
    );
    await removeRows(expired.slice(0, MAX_EXPIRED));
  }
};
