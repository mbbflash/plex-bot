import { SheetMirror } from '../src/infrastructure/sheet-mirror';
import { copyToDatabase } from '../scripts/production-storage';
import { copySheets } from './support/copy-sheets';
import { dynamoMemory } from './support/dynamo-memory';

const row = (id: string, users = '7') => ({ request_id: id, id: `tt-${id}`, users });
let output: jest.SpyInstance;
beforeEach(() => {
  output = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
  jest.spyOn(console, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

const ids = (rows: Record<string, string>[]) => rows.map((item) => item.request_id);

it('copies only the tables just written, as plain text', async () => {
  const { database } = dynamoMemory();
  const sheets = copySheets();
  const mirror = new SheetMirror(database, () => sheets.google);
  await mirror.copyChanges();
  expect(sheets.loadInfo).not.toHaveBeenCalled();

  await database.insert('bot_users', { user_id: '7', name: '=IMPORTXML("x")' });
  await mirror.copyChanges();
  expect(sheets.data.bot_users).toEqual([
    expect.objectContaining({ user_id: '7', name: '=IMPORTXML("x")' }),
  ]);
  expect(sheets.writes.mock.calls).toEqual([['add', 'bot_users', { raw: true }]]);
});

it('repairs manual edits, missing rows and extra rows', async () => {
  const { database } = dynamoMemory();
  for (const id of ['b', 'a', 'c']) {
    await database.insert('requests', row(id));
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
  const { database } = dynamoMemory();
  const sheets = copySheets();
  const mirror = new SheetMirror(
    database,
    () => sheets.google,
    () => now
  );
  sheets.loadInfo.mockRejectedValueOnce(new Error('contains request data'));
  await database.insert('requests', row('a'));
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

it('migrates every row in order, can be repeated, and leaves Sheets identical', async () => {
  const { database } = dynamoMemory();
  const sheets = copySheets({
    requests: [row('b'), row('a')],
    bot_control: [{ key: 'recovery', mode: 'normal', started_at: '0', last_tick_at: '0' }],
  });
  await copyToDatabase(sheets.source, database);
  sheets.data.requests.pop();
  await copyToDatabase(sheets.source, database);
  expect((await database.read('requests')).map((item) => item.id)).toEqual(['b']);
  expect(await new SheetMirror(database, () => sheets.google).copyAll()).toBe(true);
  expect(sheets.writes).not.toHaveBeenCalled();
});

it('stops the migration on rows without a stable identity', async () => {
  const { database } = dynamoMemory();
  const sheets = copySheets({ requests: [{ id: 'tt1' }] });
  await expect(copyToDatabase(sheets.source, database)).rejects.toThrow('identity');
  const duplicated = copySheets({ requests: [row('a'), row('a', '8')] });
  await expect(copyToDatabase(duplicated.source, database)).rejects.toThrow();
});

it('shares the writes of one execution among all the tables', async () => {
  let now = 0;
  const { database } = dynamoMemory();
  const users = Array.from({ length: 15 }, (_, index) => ({ user_id: `${index}`, name: 'vero' }));
  const requests = Array.from({ length: 15 }, (_, index) => row(`r${index}`));
  for (const [index, item] of requests.entries()) {
    await database.insert('requests', item);
    await database.insert('bot_users', users[index]);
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
