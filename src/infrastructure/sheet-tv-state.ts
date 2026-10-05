import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { validateCell } from '../domain/request-actions';
import { parseTvState, type TvState, type TvTable } from '../domain/tv-state';
import { requireSheetHeaders } from './sheet-season-contexts';

export const tvHeaders = ['id', 'payload'];
export const tvTables: TvTable[] = ['series_request_batches', 'series_follows', 'content_issues'];
const assertTable = (table: TvTable, state: TvState) => {
  const expected =
    state.kind === 'follow'
      ? 'series_follows'
      : state.kind === 'issue'
        ? 'content_issues'
        : 'series_request_batches';
  if (table !== expected) {
    throw new Error('TV state stored in wrong worksheet');
  }
};
const rows = async (doc: GoogleSpreadsheet, table: TvTable) => {
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle[table];
  if (!sheet) {
    throw new Error('Prepare TV worksheets before enabling the flow');
  }
  await sheet.loadHeaderRow();
  requireSheetHeaders(sheet, tvHeaders);
  return { sheet, rows: await sheet.getRows() };
};
export const listTvState = async (doc: GoogleSpreadsheet, table: TvTable): Promise<TvState[]> => {
  const loaded = await rows(doc, table);
  const states = loaded.rows.map((row) => {
    const state = parseTvState(String(row.get('payload')));
    assertTable(table, state);
    if (state.id !== String(row.get('id'))) {
      throw new Error('Inconsistent TV row');
    }
    return state;
  });
  if (new Set(states.map((state) => state.id)).size !== states.length) {
    throw new Error('Ambiguous TV state');
  }
  return states;
};
export const putTvState = async (doc: GoogleSpreadsheet, table: TvTable, state: TvState) => {
  const payload = validateCell(JSON.stringify(state));
  parseTvState(payload);
  assertTable(table, state);
  const loaded = await rows(doc, table);
  const matches = loaded.rows.filter((row) => row.get('id') === state.id);
  if (matches.length > 1) {
    throw new Error('Ambiguous TV state');
  }
  if (matches[0]) {
    matches[0].assign({ payload });
    await matches[0].save();
  } else {
    try {
      await loaded.sheet.addRow({ id: state.id, payload });
    } catch (error) {
      const saved = (await listTvState(doc, table)).find((item) => item.id === state.id);
      if (!saved || JSON.stringify(saved) !== payload) {
        throw error;
      }
    }
  }
};
