jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

import { accessProfile } from '../src/domain/user-access';
import { prepareUserAccess, SheetUserAccessStore } from '../src/infrastructure/sheet-user-access';
import { sheetMemory } from './support/sheet-memory';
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

it('approves everyone in the history, with the username only for the creator', async () => {
  const memory = sheetMemory(requests);
  memory.follows.data.push({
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
  await prepareUserAccess(memory.doc);
  expect(memory.users.data.map((row) => [row.user_id, row.username, row.status])).toEqual([
    ['20', 'anna_rossi', 'approved'],
    ['21', '', 'approved'],
    ['22', '', 'approved'],
    ['23', '', 'approved'],
  ]);
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining('"skipped":1'));
});

it('never readmits an excluded person at the next release', async () => {
  const memory = sheetMemory(requests);
  await prepareUserAccess(memory.doc);
  await new SheetUserAccessStore(memory.doc).update('20', { status: 'revoked' });
  await prepareUserAccess(memory.doc);
  expect(memory.users.data).toHaveLength(3);
  expect(await new SheetUserAccessStore(memory.doc).get('20')).toMatchObject({ status: 'revoked' });
});

it('stores names as raw text and keeps the first saved record', async () => {
  const memory = sheetMemory();
  const store = new SheetUserAccessStore(memory.doc);
  const user = accessUser('20', { name: '=IMPORTXML("x")', status: 'denied' });
  await store.add(user);
  expect(memory.users.addRow).toHaveBeenCalledWith(expect.anything(), { raw: true });
  expect(await store.add(accessUser('20'))).toMatchObject({ status: 'denied' });
  expect(memory.users.data).toHaveLength(1);
});

it('merges a profile change with an exclusion written meanwhile', async () => {
  const memory = sheetMemory();
  const store = new SheetUserAccessStore(memory.doc);
  await store.add(accessUser('20'));
  await store.get('20');
  memory.users.data[0].status = 'revoked';
  expect(await store.update('20', { name: 'Nuovo' })).toMatchObject({ status: 'revoked' });
});

it('reads through a short cache and treats an unknown status as closed', async () => {
  const memory = sheetMemory();
  memory.users.data.push({ user_id: '20', status: 'aprovato' });
  let now = 0;
  const store = new SheetUserAccessStore(memory.doc, () => now);
  expect(await store.get('20')).toMatchObject({ status: 'denied' });
  await store.get('21');
  expect(memory.users.getRows).toHaveBeenCalledTimes(1);
  memory.users.data[0].status = 'approved';
  now = 30_000;
  expect(await store.get('20')).toMatchObject({ status: 'approved' });
});

it('cleans invisible characters and line breaks from names', () => {
  expect(accessProfile({ first_name: 'Anna\n\u202eok', last_name: ' Rossi ' }).name).toBe(
    'Anna ok Rossi'
  );
  expect(accessProfile({ first_name: '\u200b' }).name).toBeUndefined();
});
