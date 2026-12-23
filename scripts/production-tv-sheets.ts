import type { GoogleSpreadsheet } from 'google-spreadsheet';
import type { TableDocument } from '../src/infrastructure/table-document';
import { tvHeaders, tvTables, listTvState } from '../src/infrastructure/sheet-tv-state';
import { goalsFromCell } from '../src/domain/episode-goals';
import { notificationEvents } from '../src/bot/tv-notifications';
export const verifyTvProvider = (env: Record<string, string>) => {
  if (env.TMDB_READ_ACCESS_TOKEN && !(env.TMDB_ATTRIBUTION_LOGO_URL ?? '').startsWith('https://')) {
    throw new Error('TMDB requires a public HTTPS attribution logo URL');
  }
};

/** Executed only by the drained production preparation workflow. */
export const prepareTvSheets = async (doc: GoogleSpreadsheet) => {
  await doc.loadInfo();
  for (const table of tvTables) {
    const sheet =
      doc.sheetsByTitle[table] ?? (await doc.addSheet({ title: table, headerValues: tvHeaders }));
    await sheet.loadHeaderRow();
    if (tvHeaders.some((header) => !sheet.headerValues.includes(header))) {
      throw new Error('Existing TV worksheet has incompatible headers');
    }
  }
  await verifyTvSheets(doc);
};
export const verifyTvSheets = async (doc: TableDocument) => {
  for (const table of tvTables) {
    await listTvState(doc, table);
  }
  const requests = await doc.sheetsById[0].getRows();
  for (const row of requests) {
    goalsFromCell(String(row.get('episode_goals') ?? '') || undefined);
    notificationEvents(String(row.get('episode_events') ?? '') || undefined);
  }
  console.log(JSON.stringify({ tvSheetsVerified: true, tables: tvTables }));
};
