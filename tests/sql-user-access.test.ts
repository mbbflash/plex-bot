import { accessProfile } from '../src/domain/user-access';
import { prepareUserAccess, SqlUserAccessStore } from '../src/infrastructure/sql-user-access';
import { memoryDatabase } from './support/memory-database';
import { accessUser } from './support/user-access';

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const requests = [
  { users: '20&21', madeby: 'anna_rossi' },
  { users: '22', madeby: '' },
  { users: 'vecchio_utente', madeby: 'vecchio_utente' },
];

const withHistory = async () => {
  const memory = memoryDatabase();
  await memory.seed('requests', ...requests);
  return memory;
};

it('approves everyone in the history, with the username only for the creator', async () => {
  const memory = await withHistory();
  await memory.seed('series_follows', {
    id: 'f',
    payload: JSON.stringify({
      id: 'f',
      kind: 'follow',
      user: '23',
      chat: 23,
      imdb: 'tt1',
      season: 1,
      active: true,
      seen: [],
      nextCheck: 0,
      events: [],
    }),
  });
  await prepareUserAccess(memory.database);
  expect(memory.rows('bot_users').map((row) => [row.user_id, row.username, row.status])).toEqual([
    ['20', 'anna_rossi', 'approved'],
    ['21', '', 'approved'],
    ['22', '', 'approved'],
    ['23', '', 'approved'],
  ]);
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining('"skipped":1'));
});

it('never readmits an excluded person at the next release', async () => {
  const memory = await withHistory();
  await prepareUserAccess(memory.database);
  await new SqlUserAccessStore(memory.database).update('20', { status: 'revoked' });
  await prepareUserAccess(memory.database);
  expect(memory.rows('bot_users')).toHaveLength(3);
  expect(await new SqlUserAccessStore(memory.database).get('20')).toMatchObject({
    status: 'revoked',
  });
});

it('stores names as written and keeps the first saved record', async () => {
  const memory = memoryDatabase();
  const store = new SqlUserAccessStore(memory.database);
  const user = accessUser('20', { name: '=IMPORTXML("x")', status: 'denied' });
  await store.add(user);
  expect(memory.rows('bot_users')[0].name).toBe('=IMPORTXML("x")');
  expect(await store.add(accessUser('20'))).toMatchObject({ status: 'denied' });
  expect(memory.rows('bot_users')).toHaveLength(1);
});

it('merges a profile change with an exclusion written meanwhile', async () => {
  const memory = memoryDatabase();
  const store = new SqlUserAccessStore(memory.database);
  await store.add(accessUser('20'));
  await store.get('20');
  await new SqlUserAccessStore(memory.database).update('20', { status: 'revoked' });
  expect(await store.update('20', { name: 'Nuovo' })).toMatchObject({ status: 'revoked' });
});

it('reads through a short cache and treats an unknown status as closed', async () => {
  const memory = memoryDatabase();
  await memory.seed('bot_users', { user_id: '20', status: 'aprovato' });
  const getRows = jest.spyOn(memory.database.table('bot_users'), 'getRows');
  let now = 0;
  const store = new SqlUserAccessStore(memory.database, () => now);
  expect(await store.get('20')).toMatchObject({ status: 'denied' });
  await store.get('21');
  expect(getRows).toHaveBeenCalledTimes(1);
  await new SqlUserAccessStore(memory.database).update('20', { status: 'approved' });
  now = 30_000;
  expect(await store.get('20')).toMatchObject({ status: 'approved' });
});

it('cleans invisible characters and line breaks from names', () => {
  expect(accessProfile({ first_name: 'Anna\n\u202eok', last_name: ' Rossi ' }).name).toBe(
    'Anna ok Rossi'
  );
  expect(accessProfile({ first_name: '\u200b' }).name).toBeUndefined();
});
