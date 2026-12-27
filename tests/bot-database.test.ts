import { BotDatabase } from '../src/infrastructure/bot-database';
import { SqlRequestStore } from '../src/infrastructure/sql-request-store';
import { prepareTables } from '../src/configured-bot';
import { localDatabase } from '../src/infrastructure/local-database';

const request = (id: string) => ({
  request_id: id,
  id: `imdb.com/title/${id}`,
  madeby: 'prova',
  users: '7',
  timestamp: '2026-01-01T10:00:00.000Z',
});

beforeEach(() => jest.spyOn(console, 'log').mockImplementation());
afterEach(() => jest.restoreAllMocks());

it('keeps rows, order and changes after a restart', async () => {
  const sql = localDatabase();
  const store = new SqlRequestStore(new BotDatabase(sql));
  for (const id of ['tt3', 'tt1', 'tt2']) {
    await store.saveRequest(request(id));
  }
  await store.updateRequest({ request_id: 'tt1' }, { status: 'completata' });

  const restarted = new BotDatabase(sql);
  expect((await restarted.read('requests')).map((row) => row.id)).toEqual(['tt3', 'tt1', 'tt2']);
  await expect(new SqlRequestStore(restarted).getRow({ request_id: 'tt1' })).resolves.toMatchObject(
    { status: 'completata', users: '7' }
  );
});

it('reads the database once and then answers from memory', async () => {
  const sql = localDatabase();
  const exec = jest.spyOn(sql, 'exec');
  const database = new BotDatabase(sql);
  exec.mockClear();
  await database.table('requests').getRows();
  await database.table('requests').getRows();
  expect(exec).toHaveBeenCalledTimes(1);
});

it('never overwrites an existing key or a row changed in the meantime', async () => {
  const database = new BotDatabase(localDatabase());
  const requests = database.table('requests');
  await requests.addRow(request('tt1'));
  await expect(requests.addRow(request('tt1'))).rejects.toThrow();
  const [first] = await requests.getRows();
  const [second] = await requests.getRows();
  first.set('status', 'completata');
  await first.save();
  second.set('status', 'declinata');
  await expect(second.save()).rejects.toThrow('changed after it was read');
  second.set('request_id', 'other');
  await expect(second.save()).rejects.toThrow('immutable');
  expect((await database.read('requests'))[0].data.status).toBe('completata');
});

it('reports the changed tables once and refuses anonymous rows', async () => {
  const database = new BotDatabase(localDatabase());
  await database.table('bot_users').addRows([{ user_id: 7 }, { user_id: 8 }]);
  expect(database.takeChanged()).toEqual(['bot_users']);
  expect(database.takeChanged()).toEqual([]);
  await expect(database.table('bot_users').addRow({ name: 'x' })).rejects.toThrow('identity');
});

it('prepares an empty database, and repeating it changes nothing', async () => {
  const database = new BotDatabase(localDatabase());
  await prepareTables(database);
  await prepareTables(database);
  expect(await database.read('bot_control')).toHaveLength(1);
  expect(await database.read('bot_panels')).toHaveLength(1);
});

it('joins a second user without losing the first, whatever order the keys have', async () => {
  const store = new SqlRequestStore(new BotDatabase(localDatabase()));
  await store.saveRequest(request('tt2'));
  await store.saveRequest(request('tt1'));
  expect((await store.addUser({ request_id: 'tt2' }, 8, 'join')).users).toBe('7&8');
  await expect(store.saveRequest({ ...request('tt2'), request_id: 'other' })).rejects.toThrow(
    'already exists'
  );
  expect((await store.getRowsByUser(7)).map((row) => row.request_id)).toEqual(['tt2', 'tt1']);
});
