import { contextDisposition } from '../domain/context-maintenance';
import type { TvNotification } from '../domain/tv-state';
import type { BotDatabase } from './bot-database';
import type { TableRow } from './stored-tables';

/** Scelte aperte che una persona può avere insieme: oltre, la più vecchia lascia il posto. */
const MAX_CONTEXTS = 40;
/** Ogni riga tolta è una scrittura del piano gratuito: il resto passa al giro successivo. */
const MAX_EXPIRED = 20;
/** Un avviso chiuso serve solo a capire un problema recente: dopo restano dati personali inutili. */
const ARCHIVE_MS = 90 * 24 * 60 * 60_000;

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

/** `retryAt` segue di pochi minuti l'ultimo invio; un avviso mai inviato vale 0. */
const isOldNotice = (row: TableRow, now: number): boolean => {
  try {
    const { retryAt } = JSON.parse(String(row.get('payload'))) as Partial<TvNotification>;
    return typeof retryAt === 'number' && retryAt < now - ARCHIVE_MS;
  } catch {
    return false;
  }
};

/** Toglie gli avvisi chiusi da più di 90 giorni. */
export const removeOldNotices = async (database: BotDatabase, now: number): Promise<void> => {
  const rows = await database.table('notification_archive').getRows();
  await removeRows(rows.filter((row) => isOldNotice(row, now)).slice(0, MAX_EXPIRED));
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
