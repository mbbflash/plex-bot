import { readSheetValue, invalidateSheetReads } from './sheet-read-scope';
import type { GoogleSpreadsheet, GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import { parseSeasonContext, SeasonContext } from '../domain/season-intent';
import { validateCell } from '../domain/request-actions';

export const requireSheetHeaders = (sheet: GoogleSpreadsheetWorksheet, headers: string[]): void => {
  if (headers.some((header) => !sheet.headerValues.includes(header))) {
    throw new Error('Prepare required Sheet headers before release');
  }
};

const contextSheet = async (doc: GoogleSpreadsheet): Promise<GoogleSpreadsheetWorksheet> => {
  await readSheetValue(doc, 'info', () => doc.loadInfo());
  const sheet = doc.sheetsByTitle['season_contexts'];
  if (!sheet) {
    throw new Error('Prepare the season_contexts sheet before release');
  }
  await sheet.loadHeaderRow();
  requireSheetHeaders(sheet, ['token', 'chat_id', 'expires_at', 'payload']);
  return sheet;
};

export const saveSeasonContexts = async (
  doc: GoogleSpreadsheet,
  contexts: SeasonContext[]
): Promise<void> => {
  if (!contexts.length) {
    return;
  }
  const records = contexts.map((context) => ({
    token: context.token,
    chat_id: String(context.chatId),
    expires_at: new Date(context.expiresAt).toISOString(),
    payload: validateCell(JSON.stringify(parseSeasonContext(JSON.stringify(context)))),
  }));
  await (await contextSheet(doc)).addRows(records);
  invalidateSheetReads(doc, 'season-contexts');
};

export const getSeasonContext = async (
  doc: GoogleSpreadsheet,
  token: string
): Promise<SeasonContext | undefined> => {
  const rows = await readSheetValue(doc, 'season-contexts', async () =>
    (await contextSheet(doc)).getRows()
  );
  const matches = rows.filter((row) => row.get('token') === token);
  if (matches.length > 1) {
    throw new Error('Ambiguous season context');
  }
  const row = matches[0];
  if (!row) {
    return undefined;
  }
  const context = parseSeasonContext(String(row.get('payload')));
  if (
    context.token !== token ||
    String(context.chatId) !== String(row.get('chat_id')) ||
    new Date(context.expiresAt).toISOString() !== row.get('expires_at')
  ) {
    throw new Error('Inconsistent season context');
  }
  return context;
};
