import type { GoogleSpreadsheet } from 'google-spreadsheet';
jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));
import { SheetRequestStore } from '../src/infrastructure/sheet-request-store';
import {
  acceptedSeasonIntents,
  mergeSeasonIntent,
  seasonAction,
  seasonContext,
  seasonIntent,
} from '../src/domain/season-intent';
import { IMDB, library, range } from './support/present-series';

const mutable = (data: Record<string, unknown>) => ({
  get: (key: string) => data[key],
  toObject: () => ({ ...data }),
  assign: jest.fn((update: Record<string, unknown>) => Object.assign(data, update)),
  save: jest.fn().mockResolvedValue(undefined),
});
const selected = (episodes: number[]) =>
  seasonIntent(IMDB, 1, { status: 'present', entries: [library('a', { 1: episodes })] });

const fixture = () => {
  const data = {
    id: IMDB,
    season: 1,
    request_id: 'instance',
    timestamp: '2026-10-01',
    users: '7',
    madeby: 'alice',
    status: '',
    season_intents: mergeSeasonIntent(undefined, selected([1, 3]), '7'),
  };
  const row = mutable(data);
  const sheet = {
    headerValues: [
      'season_intents',
      'action_ids',
      'log_coverage',
      'log_observed_at',
      'delivery_status',
    ],
    getRows: jest.fn().mockResolvedValue([row]),
    addRow: jest.fn(),
  };
  const contextRows: ReturnType<typeof mutable>[] = [];
  const contextSheet = {
    headerValues: ['token', 'chat_id', 'expires_at', 'payload'],
    loadHeaderRow: jest.fn(),
    getRows: jest.fn(async () => contextRows),
    addRows: jest.fn(async (records: Record<string, unknown>[]) => {
      contextRows.push(...records.map(mutable));
    }),
  };
  const doc = {
    loadInfo: jest.fn(),
    sheetsById: { 0: sheet },
    sheetsByTitle: { season_contexts: contextSheet },
  } as unknown as GoogleSpreadsheet;
  return { data, row, doc, store: new SheetRequestStore(doc), contextRows, contextSheet };
};

it('reads a persisted batch in another store instance, and fails closed on inconsistent tokens', async () => {
  const f = fixture();
  const contexts = [seasonContext(10, selected([1, 3])), seasonContext(10, selected(range(1, 8)))];
  await f.store.saveSeasonContexts(contexts);
  expect(f.contextSheet.addRows).toHaveBeenCalledTimes(1);
  expect(await new SheetRequestStore(f.doc).getSeasonContext(contexts[0].token)).toEqual(
    contexts[0]
  );
  f.contextRows[0].assign({ chat_id: '999' });
  await expect(f.store.getSeasonContext(contexts[0].token)).rejects.toThrow('Inconsistent');
});

it('rejects missing operational headers before publishing context rows', async () => {
  const f = fixture();
  f.contextSheet.headerValues = ['token'];
  await expect(f.store.saveSeasonContexts([seasonContext(10, selected([1, 3]))])).rejects.toThrow(
    'headers'
  );
  expect(f.contextSheet.addRows).not.toHaveBeenCalled();
});

it('merges two concurrently queued widenings with users, action history and delivery in each row save', async () => {
  const f = fixture();
  const contexts = [
    seasonContext(10, selected(range(1, 8))),
    seasonContext(10, selected([1, 2, 4])),
  ].map((context) => ({ ...context, requestId: 'instance' }));
  await Promise.all(
    contexts.map((context, index) =>
      f.store.addUser({ request_id: 'instance' }, 8 + index, `click-${index}`, {
        context,
        coverage: `snapshot-${index}`,
        observedAt: '2026-10-04',
      })
    )
  );
  expect(acceptedSeasonIntents(f.data.season_intents).map((need) => need.users)).toEqual([
    ['7'],
    ['8'],
    ['9'],
  ]);
  expect(f.data.users).toBe('7&8&9');
  expect(f.row.save).toHaveBeenCalledTimes(2);
  expect(f.row.assign).toHaveBeenLastCalledWith(
    expect.objectContaining({
      users: '7&8&9',
      season_intents: expect.any(String),
      action_ids: expect.stringContaining(seasonAction(contexts[0].token)),
      delivery_status: 'pending',
      log_coverage: 'snapshot-1',
    })
  );
});

it('rejects widening without exact consent and blocks a closure that wins the race', async () => {
  const f = fixture();
  const context = seasonContext(10, selected(range(1, 8)));
  const join = { context, coverage: 'current', observedAt: '2026-10-04' };
  await expect(f.store.addUser({ request_id: 'instance' }, 8, 'click', join)).rejects.toThrow(
    'consent'
  );
  context.requestId = 'different';
  await expect(f.store.addUser({ request_id: 'instance' }, 8, 'click', join)).rejects.toThrow(
    'consent'
  );
  context.requestId = 'instance';
  await f.store.updateRequest({ request_id: 'instance' }, { status: 'completata' });
  await expect(f.store.addUser({ request_id: 'instance' }, 8, 'click', join)).rejects.toThrow(
    'closed'
  );
  expect(f.data.users).toBe('7');
});

it('keeps accepted needs and token history on an idempotent repeated join', async () => {
  const f = fixture();
  const context = seasonContext(10, selected([1, 3]));
  const join = { context, coverage: 'current', observedAt: '2026-10-04' };
  await f.store.addUser({ request_id: 'instance' }, 8, 'click', join);
  await f.store.addUser({ request_id: 'instance' }, 8, 'click', join);
  expect(acceptedSeasonIntents(f.data.season_intents)).toHaveLength(1);
  expect(f.data.users).toBe('7&8');
  expect(await f.store.getRow({ action_id: seasonAction(context.token) })).toMatchObject({
    request_id: 'instance',
  });
});
