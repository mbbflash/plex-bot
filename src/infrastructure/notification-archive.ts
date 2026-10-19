import type { GoogleSpreadsheet, GoogleSpreadsheetRow } from 'google-spreadsheet';
import { requestNotificationEvents } from '../domain/request-notifications';
import type { TvNotification } from '../domain/tv-state';
import { requireSheetHeaders } from './sheet-season-contexts';
import { readSheetValue, invalidateSheetReads } from './sheet-read-scope';

export const notificationArchiveHeaders = ['id', 'owner', 'payload'];

type ArchiveEntry = { id: string; owner: string; payload: string };
const archiveIndex = (rows: Pick<GoogleSpreadsheetRow, 'get'>[]) => {
  const index = new Map<string, ArchiveEntry>();
  for (const row of rows) {
    const item = {
      id: String(row.get('id')),
      owner: String(row.get('owner')),
      payload: String(row.get('payload')),
    };
    if (index.has(item.id)) {
      throw new Error('Ambiguous notification archive identity');
    }
    index.set(item.id, item);
  }
  return index;
};

export const prepareNotificationArchive = async (doc: GoogleSpreadsheet) => {
  await doc.loadInfo();
  if (!doc.sheetsByTitle.notification_archive) {
    await doc.addSheet({ title: 'notification_archive', headerValues: notificationArchiveHeaders });
  }
  await verifyNotificationArchive(doc);
};

export const verifyNotificationArchive = async (doc: GoogleSpreadsheet) => {
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle.notification_archive;
  if (!sheet) {
    throw new Error('Prepare notification_archive before release');
  }
  await sheet.loadHeaderRow();
  requireSheetHeaders(sheet, notificationArchiveHeaders);
};

/** Archive only terminal outcomes already persisted, so a failed compaction cannot resend them. */
export const compactNotificationEvents = async (
  doc: GoogleSpreadsheet,
  owner: string,
  incoming: TvNotification[],
  persisted: TvNotification[]
): Promise<TvNotification[]> => {
  const terminal = persisted.filter((event) => event.delivered || event.failed);
  if (!terminal.length && !incoming.some((event) => event.delivered || event.failed)) {
    return incoming;
  }
  const sheet = doc.sheetsByTitle?.notification_archive;
  // Compatibility with old schemas: release verification requires the archive before activation.
  if (!sheet) {
    return incoming;
  }
  await sheet.loadHeaderRow();
  requireSheetHeaders(sheet, notificationArchiveHeaders);
  const load = () => sheet.getRows();
  const rows = await readSheetValue(doc, 'notification-archive', load);
  const known = archiveIndex(rows);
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
    try {
      await sheet.addRows(additions);
    } catch (error) {
      invalidateSheetReads(doc);
      const saved = archiveIndex(await load());
      if (
        !additions.every(
          (item) =>
            saved.get(item.id)?.owner === owner && saved.get(item.id)?.payload === item.payload
        )
      ) {
        throw error;
      }
    }
    invalidateSheetReads(doc, 'notification-archive');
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
  doc: GoogleSpreadsheet,
  owner: string,
  incoming?: string,
  persisted?: string
) =>
  JSON.stringify(
    await compactNotificationEvents(
      doc,
      owner,
      requestNotificationEvents(incoming),
      requestNotificationEvents(persisted)
    )
  );
