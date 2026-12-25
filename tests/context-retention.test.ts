import { SqlDocument } from '../src/infrastructure/sql-document';
import { SheetRequestStore } from '../src/infrastructure/sheet-request-store';
import { SheetMirror } from '../src/infrastructure/sheet-mirror';
import { createTvContext } from '../src/bot/tv-common';
import { copySheets } from './support/copy-sheets';
import { IMDB } from './support/present-series';
import { sqlite } from './support/sqlite';

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation();
  jest.spyOn(process.stdout, 'write').mockReturnValue(true);
});
afterEach(() => jest.restoreAllMocks());

const TABLE = 'series_request_batches';
const context = (user: number) =>
  createTvContext(user, { chat: user, imdb: IMDB, season: 1, mode: 'request' });

const row = (id: string) => ({ id, payload: `{"id":"${id}"}` });

it('keeps only the latest choices of each person', async () => {
  const document = new SqlDocument(sqlite());
  const store = new SheetRequestStore(document);
  const other = context(8);
  await store.putTvState!(TABLE, other);
  const own = Array.from({ length: 45 }, () => context(7));
  for (const item of own) {
    await store.putTvState!(TABLE, item);
  }
  const ids = (await document.read(TABLE)).map(({ id }) => id);
  expect(ids).toEqual([other.id, ...own.slice(5).map(({ id }) => id)]);
});

it('removes expired choices a few at a time and only those', async () => {
  const sql = sqlite();
  const document = new SqlDocument(sql);
  const store = new SheetRequestStore(document);
  for (let user = 1; user <= 25; user++) {
    await store.putTvState!(TABLE, { ...context(user), expiresAt: 1 });
  }
  const live = context(99);
  await store.putTvState!(TABLE, live);
  document.takeChanged();
  expect(document.hasChanges()).toBe(false);
  await store.removeExpiredContexts!(Date.now());
  expect(document.hasChanges()).toBe(true);
  expect(await document.read(TABLE)).toHaveLength(6);
  await store.removeExpiredContexts!(Date.now());
  // Anche dopo un riavvio restano solo quelle ancora valide.
  expect((await new SqlDocument(sql).read(TABLE)).map(({ id }) => id)).toEqual([live.id]);
});

it('removes the same rows from the copy without rewriting the others', async () => {
  const document = new SqlDocument(sqlite());
  for (const id of ['b', 'c']) {
    await document.sheetsByTitle[TABLE]!.addRow(row(id));
  }
  const sheets = copySheets({ [TABLE]: [row('a'), row('b'), row('c')] });
  await new SheetMirror(document, () => sheets.google).copyAll();
  expect(sheets.data[TABLE].map(({ id }) => id)).toEqual(['b', 'c']);
  expect(sheets.writes.mock.calls.filter(([, table]) => table === TABLE)).toEqual([
    ['delete', TABLE],
  ]);
});
