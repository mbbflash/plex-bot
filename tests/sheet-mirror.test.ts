import { SheetMirror } from '../src/infrastructure/sheet-mirror';
import { copySheets } from './support/copy-sheets';
import { memoryDatabase } from './support/memory-database';

const row = (id: string, users = '7') => ({ request_id: id, id: `tt-${id}`, users });
let output: jest.SpyInstance;
beforeEach(() => {
  output = jest.spyOn(console, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

const ids = (rows: Record<string, string>[]) => rows.map((item) => item.request_id);

it('copies only the tables just written, as plain text', async () => {
  const { database } = memoryDatabase();
  const sheets = copySheets();
  const mirror = new SheetMirror(database, () => sheets.google);
  await mirror.copyChanges();
  expect(sheets.loadInfo).not.toHaveBeenCalled();

  await database.table('bot_users').addRow({ user_id: '7', name: '=IMPORTXML("x")' });
  await mirror.copyChanges();
  expect(sheets.data.bot_users).toEqual([
    expect.objectContaining({ user_id: '7', name: '=IMPORTXML("x")' }),
  ]);
  expect(sheets.writes.mock.calls).toEqual([['add', 'bot_users', { raw: true }]]);
});

it('repairs manual edits, missing rows and extra rows', async () => {
  const { database } = memoryDatabase();
  for (const id of ['b', 'a', 'c']) {
    await database.table('requests').addRow(row(id));
  }
  const sheets = copySheets({ requests: [row('b'), row('a', 'changed by hand')] });
  const mirror = new SheetMirror(database, () => sheets.google);
  expect(await mirror.copyAll()).toBe(true);
  expect(ids(sheets.data.requests)).toEqual(['b', 'a', 'c']);
  expect(sheets.data.requests[1].users).toBe('7');

  sheets.data.requests.push(row('x'), row('y'));
  await mirror.copyAll();
  expect(ids(sheets.data.requests)).toEqual(['b', 'a', 'c']);
  sheets.writes.mockClear();
  await mirror.copyAll();
  expect(sheets.writes).not.toHaveBeenCalled();
});

it('never fails the bot when Google is down, waits, then catches up', async () => {
  let now = 0;
  const { database } = memoryDatabase();
  const sheets = copySheets();
  const mirror = new SheetMirror(
    database,
    () => sheets.google,
    () => now
  );
  sheets.loadInfo.mockRejectedValueOnce(new Error('contains request data'));
  await database.table('requests').addRow(row('a'));
  await mirror.copyChanges();
  await mirror.copyChanges();
  expect(sheets.loadInfo).toHaveBeenCalledTimes(1);
  const logs = output.mock.calls.join('');
  expect(logs).toContain('MirrorError');
  expect(logs).not.toContain('contains request data');

  now = 5 * 60_000;
  await mirror.copyChanges();
  expect(ids(sheets.data.requests)).toEqual(['a']);
});

it('shares the writes of one execution among all the tables', async () => {
  let now = 0;
  const { database } = memoryDatabase();
  const users = Array.from({ length: 15 }, (_, index) => ({ user_id: `${index}`, name: 'vero' }));
  const requests = Array.from({ length: 15 }, (_, index) => row(`r${index}`));
  for (const [index, item] of requests.entries()) {
    await database.table('requests').addRow(item);
    await database.table('bot_users').addRow(users[index]);
  }
  const sheets = copySheets({
    requests: requests.map((item) => ({ ...item, users: 'a mano' })),
    bot_users: users.map((item) => ({ ...item, name: 'a mano' })),
  });
  const mirror = new SheetMirror(
    database,
    () => sheets.google,
    () => now
  );
  expect(await mirror.copyAll()).toBe(false);
  expect(sheets.writes).toHaveBeenCalledTimes(20);
  expect(mirror.unfinished()).toBe(true);
  now += 60_000;
  await mirror.copyChanges();
  expect(mirror.unfinished()).toBe(false);
  expect(sheets.writes).toHaveBeenCalledTimes(30);
});
