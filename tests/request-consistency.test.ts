jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));

import type { RequestRecord } from '../src/domain/request';
import { createSerialQueue, serializeBotUpdate } from '../src/domain/serial-queue';
import { requestActions, withRequestAction } from '../src/domain/request-actions';
import { requestConsistencyReport } from '../src/domain/request-consistency-report';
import { SheetRequestStore } from '../src/infrastructure/sheet-request-store';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import { handleLogChannelCallback } from '../src/bot/handlers/log-channel-handler';
import { buildApi, plexResult, query } from './support/present-series';

const record = (extra: Partial<RequestRecord> = {}): RequestRecord => ({
  request_id: 'one',
  id: 'imdb.com/title/tt1234567',
  users: '7',
  madeby: 'alice',
  timestamp: '2026-10-04T12:00:00Z',
  action_ids: '["create"]',
  ...extra,
});

const memory = (initial: RequestRecord[] = []) => {
  const data = initial.map((row) => ({ ...row }));
  let lostAppend = false;
  let failAppend = false;
  const sheet = {
    headerValues: ['episode_events'],
    getRows: jest.fn(async () =>
      data.map((persisted) => {
        const snapshot = { ...persisted };
        return {
          get: (key: keyof RequestRecord) => snapshot[key],
          toObject: () => ({ ...snapshot }),
          assign: (update: Partial<RequestRecord>) => Object.assign(snapshot, update),
          save: async () => {
            Object.assign(persisted, snapshot);
          },
        };
      })
    ),
    addRow: jest.fn(async (row: RequestRecord) => {
      if (failAppend) {
        throw new Error('Unavailable');
      }
      data.push({ ...row });
      if (lostAppend) {
        throw new Error('Response lost');
      }
    }),
  };
  const doc = {
    loadInfo: async () => undefined,
    sheetsById: { 0: sheet },
  } as unknown as NonNullable<ConstructorParameters<typeof SheetRequestStore>[0]>;
  return {
    data,
    sheet,
    first: new SheetRequestStore(doc),
    second: new SheetRequestStore(doc),
    loseAppend: () => {
      lostAppend = true;
    },
    failAppend: () => {
      failAppend = true;
    },
  };
};

it('releases a serial queue after errors and does not overlap operations', async () => {
  const serialize = createSerialQueue();
  const calls: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = serialize(async () => {
    calls.push('first');
    await gate;
    throw new Error('Failed');
  });
  const failure = expect(first).rejects.toThrow('Failed');
  const second = serialize(async () => {
    calls.push('second');
    return 2;
  });
  await Promise.resolve();
  expect(calls).toEqual(['first']);
  release();
  await failure;
  await expect(second).resolves.toBe(2);
});

it('serializes two stores on the same Sheet and preserves both joins as sets', async () => {
  const { first, second, data } = memory([record()]);
  await Promise.all([
    first.addUser({ request_id: 'one' }, 8, 'join8'),
    second.addUser({ request_id: 'one' }, 9, 'join9'),
  ]);
  const joined = await first.addUser({ request_id: 'one' }, 9, 'join9');
  expect(joined.users).toBe('7&8&9');
  expect(requestActions(data[0].action_ids)).toEqual(['create', 'join8', 'join9']);
  await first.updateRequest({ request_id: 'one' }, { status: 'completata' });
  await expect(second.addUser({ request_id: 'one' }, 10)).rejects.toThrow('closed');
  await expect(second.updateRequest({ request_id: 'one' }, { status: '' })).rejects.toThrow(
    'closed'
  );
});

it('rejects a second open instance but permits distinct season keys', async () => {
  const { first, second, data } = memory();
  const results = await Promise.allSettled([
    first.saveRequest(record()),
    second.saveRequest(record({ request_id: 'two', action_ids: '["create2"]' })),
  ]);
  expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
  await second.saveRequest(record({ request_id: 'season', season: 1, action_ids: '["season"]' }));
  expect(data).toHaveLength(2);
});

it('recognizes a lost append response and repeated stable instance without duplicates', async () => {
  const { first, second, data, sheet, loseAppend } = memory();
  loseAppend();
  await first.saveRequest(record());
  await second.saveRequest(record());
  expect(data).toHaveLength(1);
  expect(sheet.addRow).toHaveBeenCalledTimes(1);
});

it('does not retry an unresolved append blindly', async () => {
  const { first, sheet, failAppend } = memory();
  failAppend();
  await expect(first.saveRequest(record())).rejects.toThrow('Unavailable');
  expect(sheet.addRow).toHaveBeenCalledTimes(1);
});

it('allows only one terminal transition and one round of notifications', async () => {
  const uuid = '11111111-1111-4111-a111-111111111111';
  const { first, second, data } = memory([
    record({ request_id: uuid, chat_id: '10', msg_id: '10' }),
  ]);
  const { api, methods } = buildApi();
  const action = (code: string, id: string) => ({
    ...query(`rq:${uuid}:${code}`),
    id,
    message: {
      ...query('').message!,
      chat: { id: 10, type: 'supergroup' as const, title: 'Admin' },
      text: 'Stato: 📨 nuova',
    },
  });
  await Promise.all([
    serializeBotUpdate(() =>
      handleLogChannelCallback(action('s', 'complete'), { api, store: first })
    ),
    serializeBotUpdate(() =>
      handleLogChannelCallback(action('d', 'decline'), { api, store: second })
    ),
  ]);
  expect(data[0].status).toBe('completata');
  expect(requestActions(data[0].action_ids)).toEqual(['create', 'complete']);
  expect(methods.sendMessage).toHaveBeenCalledTimes(1);
});

it('recognizes a closed creation action from a new store and handler before Plex', async () => {
  const { second, data } = memory([record({ status: 'completata', action_ids: '["query-1"]' })]);
  const { api, methods } = buildApi();
  const plex = plexResult({ status: 'absent' });
  await createCallbackQueryHandler({ api, store: second, logChannel: '-100', plex })(
    query('movie:tt1234567')
  );
  expect(plex.find).not.toHaveBeenCalled();
  expect(data).toHaveLength(1);
  expect(methods.sendMessage).toHaveBeenCalledWith(
    10,
    expect.stringContaining('già stata registrata'),
    expect.any(Object)
  );
});

it('serializes whole submissions so concurrent users join one request', async () => {
  const { first, second, data } = memory();
  const { api } = buildApi();
  const plex = plexResult({ status: 'absent' });
  const metadata = { find: jest.fn().mockResolvedValue({ status: 'unavailable' }) };
  const one = createCallbackQueryHandler({ api, store: first, logChannel: '-100', plex, metadata });
  const two = createCallbackQueryHandler({
    api,
    store: second,
    logChannel: '-100',
    plex,
    metadata,
  });
  const next = {
    ...query('movie:tt1234567'),
    id: 'query-2',
    from: { id: 8, is_bot: false, first_name: 'Bob', username: 'bob' },
  };
  await Promise.all([
    serializeBotUpdate(() => one(query('movie:tt1234567'))),
    serializeBotUpdate(() => two(next)),
  ]);
  expect(data).toHaveLength(1);
  expect(data[0].users).toBe('7&8');
});

it('rejects corrupt or oversized durable history and reports collisions without edits', () => {
  expect(() => requestActions('{}')).toThrow('Invalid');
  expect(() => withRequestAction(undefined, 'x'.repeat(40_000))).toThrow('size limit');
  const rows = [record(), record()];
  expect(requestConsistencyReport(rows).collisions.map((item) => item.kind)).toEqual([
    'instance',
    'open',
    'action',
  ]);
  expect(rows).toEqual([record(), record()]);
});
