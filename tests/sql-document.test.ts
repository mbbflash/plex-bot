import { SqlDocument } from '../src/infrastructure/sql-document';
import { SheetRequestStore } from '../src/infrastructure/sheet-request-store';
import { prepareTables } from '../src/configured-bot';
import { sqlite } from './support/sqlite';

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
  const sql = sqlite();
  const store = new SheetRequestStore(new SqlDocument(sql));
  for (const id of ['tt3', 'tt1', 'tt2']) {
    await store.saveRequest(request(id));
  }
  await store.updateRequest({ request_id: 'tt1' }, { status: 'completata' });

  const restarted = new SqlDocument(sql);
  expect((await restarted.read('requests')).map((row) => row.id)).toEqual(['tt3', 'tt1', 'tt2']);
  await expect(
    new SheetRequestStore(restarted).getRow({ request_id: 'tt1' })
  ).resolves.toMatchObject({ status: 'completata', users: '7' });
});

it('reads the database once and then answers from memory', async () => {
  const sql = sqlite();
  const exec = jest.spyOn(sql, 'exec');
  const document = new SqlDocument(sql);
  exec.mockClear();
  await document.sheetsById[0].getRows();
  await document.sheetsById[0].getRows();
  expect(exec).toHaveBeenCalledTimes(1);
});

it('never overwrites an existing key or a row changed in the meantime', async () => {
  const document = new SqlDocument(sqlite());
  const [requests] = [document.sheetsById[0]];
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
  expect((await document.read('requests'))[0].data.status).toBe('completata');
});

it('reports the changed tables once and refuses unknown or anonymous rows', async () => {
  const document = new SqlDocument(sqlite());
  await document.sheetsByTitle.bot_users.addRows([{ user_id: 7 }, { user_id: 8 }]);
  expect(document.takeChanged()).toEqual(['bot_users']);
  expect(document.takeChanged()).toEqual([]);
  await expect(document.sheetsByTitle.bot_users.addRow({ name: 'x' })).rejects.toThrow('identity');
  await expect(document.addSheet({ title: 'x' })).rejects.toThrow('Unknown storage table');
});

it('prepares an empty database, and repeating it changes nothing', async () => {
  const document = new SqlDocument(sqlite());
  await prepareTables(document);
  await prepareTables(document);
  expect(await document.read('bot_control')).toHaveLength(1);
  expect(await document.read('bot_panels')).toHaveLength(1);
});
