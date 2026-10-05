import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { listTvState, putTvState, tvTables } from '../src/infrastructure/sheet-tv-state';
import { prepareTvSheets } from '../scripts/production-tv-sheets';
import { createTvContext } from '../src/bot/tv-common';
import { IMDB } from './support/present-series';
const mockDocument = () => {
  const rows: Record<string, unknown>[] = [];
  const sheet = () => ({
    headerValues: ['id', 'payload'],
    loadHeaderRow: jest.fn(async () => {}),
    getRows: jest.fn(async () => rows.map(row)),
    addRow: jest.fn(async (data: Record<string, unknown>) => {
      rows.push({
        ...data,
      });
      return row(data);
    }),
  });
  const tables: Record<string, ReturnType<typeof sheet>> = {
    series_request_batches: sheet(),
  };
  const doc = {
    loadInfo: jest.fn(async () => {}),
    sheetsByTitle: tables,
    sheetsById: {
      0: {
        getRows: jest.fn(async () => []),
      },
    },
    addSheet: jest.fn(async ({ title }: { title: string }) => {
      tables[title] = sheet();
      return tables[title];
    }),
  };
  return {
    doc: doc as unknown as GoogleSpreadsheet,
    raw: doc,
    rows,
    tables,
  };
};
it('prepares TV worksheets idempotently without rewriting existing content', async () => {
  const { doc, raw, tables } = mockDocument();
  await prepareTvSheets(doc);
  await prepareTvSheets(doc);
  expect(raw.addSheet).toHaveBeenCalledTimes(2);
  expect(Object.keys(tables)).toEqual(tvTables);
});
it('replays TV upserts and reconciles an unknown successful insertion', async () => {
  const { doc, rows, tables } = mockDocument(),
    ctx = createTvContext(7, {
      chat: 10,
      imdb: IMDB,
      season: 3,
    });
  tables.series_request_batches.addRow.mockImplementationOnce(async (data) => {
    rows.push({
      ...data,
    });
    throw new Error('unknown outcome');
  });
  await putTvState(doc, 'series_request_batches', ctx);
  await putTvState(doc, 'series_request_batches', {
    ...ctx,
    consumed: true,
  });
  expect(rows).toHaveLength(1);
  expect(await listTvState(doc, 'series_request_batches')).toEqual([
    {
      ...ctx,
      consumed: true,
    },
  ]);
});
it('rejects ambiguous, inconsistent and mismatched TV rows before modifying data', async () => {
  const { doc, rows } = mockDocument(),
    ctx = createTvContext(7, {
      chat: 10,
      imdb: IMDB,
      season: 3,
    });
  await putTvState(doc, 'series_request_batches', ctx);
  rows.push({
    ...rows[0],
  });
  await expect(listTvState(doc, 'series_request_batches')).rejects.toThrow('Ambiguous');
  await expect(putTvState(doc, 'series_request_batches', ctx)).rejects.toThrow('Ambiguous');
  rows.pop();
  rows[0].id = 'different';
  await expect(listTvState(doc, 'series_request_batches')).rejects.toThrow('Inconsistent');
  await expect(putTvState(doc, 'series_follows', ctx)).rejects.toThrow('wrong worksheet');
});
it('refuses incompatible headers and oversized payloads without truncating', async () => {
  const { doc, tables, rows } = mockDocument(),
    ctx = createTvContext(7, {
      chat: 10,
      imdb: IMDB,
      season: 3,
    });
  tables.series_request_batches.headerValues = ['id'];
  await expect(putTvState(doc, 'series_request_batches', ctx)).rejects.toThrow();
  tables.series_request_batches.headerValues = ['id', 'payload'];
  ctx.notice = 'x'.repeat(40001);
  await expect(putTvState(doc, 'series_request_batches', ctx)).rejects.toThrow();
  expect(rows).toHaveLength(0);
});
const row = (data: Record<string, unknown>) => ({
  get: (key: string) => data[key],
  assign: (update: Record<string, unknown>) => Object.assign(data, update),
  save: jest.fn(async () => {}),
});
