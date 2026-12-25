import { contextDisposition, type ContextTable } from '../domain/context-maintenance';
import { invalidateSheetReads, readSheetValue } from './sheet-read-scope';
import type { TableDocument, TableRow } from './table-document';

/** Scelte aperte che una persona può avere insieme: oltre, la più vecchia lascia il posto. */
const MAX_CONTEXTS = 40;
/** Ogni riga tolta da Google Sheets è una chiamata: il resto passa al giro successivo. */
const MAX_EXPIRED = 20;

const readKeys: Record<ContextTable, string> = {
  season_contexts: 'season-contexts',
  series_request_batches: 'tv:series_request_batches',
};

/** Dal fondo, così le righe ancora da togliere non cambiano posizione. */
const removeRows = async (rows: TableRow[]): Promise<void> => {
  for (const row of rows.toReversed()) {
    await row.delete();
  }
};

/** Fa spazio alle scelte nuove di una persona togliendo solo le sue più vecchie. */
export const makeRoomForContexts = async (
  doc: TableDocument,
  table: ContextTable,
  owned: TableRow[],
  incoming = 1
): Promise<void> => {
  const excess = owned.length + incoming - MAX_CONTEXTS;
  if (excess > 0) {
    await removeRows(owned.slice(0, excess));
    invalidateSheetReads(doc, readKeys[table]);
  }
};

/** Una scelta scaduta non serve più a nessuno: senza questo passaggio le tabelle crescono sempre. */
export const removeExpiredContexts = async (doc: TableDocument, now: number): Promise<void> => {
  await readSheetValue(doc, 'info', () => doc.loadInfo());
  for (const table of ['season_contexts', 'series_request_batches'] as const) {
    const rows = (await doc.sheetsByTitle[table]?.getRows()) ?? [];
    const expired = rows.filter(
      (row) => contextDisposition(table, row.toObject(), now) === 'archive-expired'
    );
    if (expired.length) {
      await removeRows(expired.slice(0, MAX_EXPIRED));
      invalidateSheetReads(doc, readKeys[table]);
    }
  }
};
