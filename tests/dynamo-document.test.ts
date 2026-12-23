jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

import { DynamoDocument, dynamoDocument } from '../src/infrastructure/dynamo-document';
import { SheetRecoveryStateStore } from '../src/infrastructure/sheet-recovery-control';
import { SheetRequestStore } from '../src/infrastructure/sheet-request-store';
import { SheetUserAccessStore } from '../src/infrastructure/sheet-user-access';
import type { RequestRecord } from '../src/domain/request';
import { dynamoMemory } from './support/dynamo-memory';
import { accessUser } from './support/user-access';

const request = (id: string, overrides: Partial<RequestRecord> = {}): RequestRecord => ({
  request_id: `request-${id}`,
  id: `https://www.imdb.com/title/${id}`,
  madeby: 'alice',
  users: '7',
  timestamp: '2026-12-23T10:00:00.000Z',
  action_ids: JSON.stringify([`action-${id}`]),
  ...overrides,
});

it('keeps Google Sheets as the database until a table is configured', () => {
  expect(dynamoDocument('')).toBeUndefined();
  expect(dynamoDocument(' ')).toBeUndefined();
  expect(dynamoDocument('plex-bot-prod')).toBeInstanceOf(DynamoDocument);
});

it('saves, finds and updates a request with the existing rules', async () => {
  const { database } = dynamoMemory();
  const store = new SheetRequestStore(database);
  for (const id of ['tt0000003', 'tt0000001', 'tt0000002']) {
    await store.saveRequest(request(id));
  }

  expect(await store.getRow({ action_id: 'action-tt0000001' })).toMatchObject({
    request_id: 'request-tt0000001',
    status: '',
  });
  await store.updateRequest({ request_id: 'request-tt0000001' }, { status: 'completata' });
  expect(await store.getRow({ id: 'tt0000001' })).toBeUndefined();
  await expect(store.saveRequest(request('tt0000002', { request_id: 'other' }))).rejects.toThrow();
  // Più pagine e chiavi in ordine diverso: conta comunque l'ordine di inserimento.
  expect((await store.getRowsByUser(7)).map((row) => row.request_id)).toEqual([
    'request-tt0000003',
    'request-tt0000001',
    'request-tt0000002',
  ]);
});

it('joins a second user without losing the first', async () => {
  const { database } = dynamoMemory();
  const store = new SheetRequestStore(database);
  await store.saveRequest(request('tt0000001'));
  const joined = await store.addUser({ request_id: 'request-tt0000001' }, 8, 'action-join');
  expect(joined.users).toBe('7&8');
});

it('refuses to overwrite a row changed by another execution', async () => {
  const { database } = dynamoMemory();
  await new SheetRequestStore(database).saveRequest(request('tt0000001'));
  const [first] = await database.sheetsById[0].getRows();
  const [second] = await database.sheetsById[0].getRows();
  first.assign({ users: '7&8' });
  await first.save();
  second.assign({ users: '7&9' });
  await expect(second.save()).rejects.toThrow();
  expect((await database.read('requests'))[0].data.users).toBe('7&8');
});

it('recognizes its own write when the first response was lost', async () => {
  const { database, faults, items } = dynamoMemory();
  const store = new SheetRequestStore(database);
  faults.loseResponse = true;
  await store.saveRequest(request('tt0000001'));
  faults.loseResponse = true;
  await store.updateRequest({ request_id: 'request-tt0000001' }, { delivery_status: 'delivered' });
  expect([...items.values()].map((row) => row.data.delivery_status)).toEqual(['delivered']);
});

it('serves access and recovery state from the same table', async () => {
  const { database } = dynamoMemory();
  const access = new SheetUserAccessStore(database);
  await access.add(accessUser('7'));
  await access.update('7', { status: 'revoked' });
  expect((await access.add(accessUser('7'))).status).toBe('revoked');

  await database.insert('bot_control', {
    key: 'recovery',
    mode: 'normal',
    started_at: '0',
    last_tick_at: '0',
  });
  const recovery = new SheetRecoveryStateStore(database);
  await recovery.write({ mode: 'fast', startedAt: 5, lastTickAt: 0 });
  expect(await recovery.read()).toEqual({ mode: 'fast', startedAt: 5, lastTickAt: 0 });
});
