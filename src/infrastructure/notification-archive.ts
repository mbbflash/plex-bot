import type { BotDatabase } from './bot-database';
import type { TableRow } from './stored-tables';
import { requestNotificationEvents } from '../domain/request-notifications';
import type { TvNotification } from '../domain/tv-state';

type ArchiveEntry = { id: string; owner: string; payload: string };
const archiveIndex = (rows: Pick<TableRow, 'get'>[]) => {
  const entries = rows.map((row) => ({
    id: String(row.get('id')),
    owner: String(row.get('owner')),
    payload: String(row.get('payload')),
  }));
  return new Map<string, ArchiveEntry>(entries.map((entry) => [entry.id, entry]));
};

/** Archive only terminal outcomes already persisted, so a failed compaction cannot resend them. */
export const compactNotificationEvents = async (
  database: BotDatabase,
  owner: string,
  incoming: TvNotification[],
  persisted: TvNotification[]
): Promise<TvNotification[]> => {
  const terminal = persisted.filter((event) => event.delivered || event.failed);
  if (!terminal.length && !incoming.some((event) => event.delivered || event.failed)) {
    return incoming;
  }
  const archive = database.table('notification_archive');
  const known = archiveIndex(await archive.getRows());
  const additions = terminal
    .filter((event) => {
      const match = known.get(event.id);
      if (match && (match.owner !== owner || match.payload !== JSON.stringify(event))) {
        throw new Error('Ambiguous notification archive identity');
      }
      return !match;
    })
    .map((event) => ({ id: event.id, owner, payload: JSON.stringify(event) }));
  if (additions.length) {
    await archive.addRows(additions);
  }
  additions.forEach((item) => known.set(item.id, item));
  return incoming.filter((event) => {
    const outcome = known.get(event.id);
    if (outcome && (outcome.owner !== owner || outcome.payload !== JSON.stringify(event))) {
      throw new Error('Archived notification outcome is immutable');
    }
    return !outcome;
  });
};

export const compactRequestEvents = async (
  database: BotDatabase,
  owner: string,
  incoming?: string,
  persisted?: string
) =>
  JSON.stringify(
    await compactNotificationEvents(
      database,
      owner,
      requestNotificationEvents(incoming),
      requestNotificationEvents(persisted)
    )
  );
