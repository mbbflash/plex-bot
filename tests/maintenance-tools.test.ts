import { ExpiringCache } from '../src/domain/expiring-cache';
import { spreadsheetId } from '../src/config/spreadsheet';
import { planContextMaintenance, contextSnapshot } from '../src/domain/context-maintenance';
import { createTvContext } from '../src/bot/tv-common';
import { newGoal } from '../src/domain/episode-goals';
import { romeDay } from '../src/domain/calendar-day';
import { seasonContext, seasonIntent } from '../src/domain/season-intent';
import { ImdbAdapter, type NameToImdbClient } from '../src/infrastructure/imdb';

it('expires cache entries and evicts the least recently used key at capacity', () => {
  let time = 0;
  const cache = new ExpiringCache<number>(2, () => time);
  cache.set('a', 1, 100);
  cache.set('b', 2, 100);
  expect(cache.get('a')).toBe(1);
  cache.set('c', 3, 100);
  expect(cache.get('b')).toBeUndefined();
  time = 100;
  expect(cache.get('a')).toBeUndefined();
  cache.set('d', 4, 100);
  expect(cache.get('d')).toBe(4);
  expect(() => new ExpiringCache(0)).toThrow('capacity');
});

it('refreshes IMDb metadata after the one-day cache lifetime', async () => {
  let time = 0;
  const client = jest.fn((_options, callback) =>
    callback(null, 'tt1234567', {
      meta: { id: 'tt1234567', name: 'Title', type: 'feature' },
    })
  ) as unknown as NameToImdbClient;
  const adapter = new ImdbAdapter(client, 100, () => new Date(time));
  await adapter.find('tt1234567', 'movie');
  time += 24 * 60 * 60_000;
  expect(adapter.cached('tt1234567', 'movie')).toBeUndefined();
  await adapter.find('tt1234567', 'movie');
  expect(client).toHaveBeenCalledTimes(2);
});

it('selects the explicitly configured spreadsheet without a development fallback to production', () => {
  const env = { GOOGLE_SPREADSHEET_ID: 'production-sheet', GOOGLE_DEV_SPREADSHEET_ID: 'dev-sheet' };
  expect(spreadsheetId(env, true)).toBe('dev-sheet');
  expect(spreadsheetId(env, false)).toBe('production-sheet');
  expect(() => spreadsheetId({ GOOGLE_SPREADSHEET_ID: 'production-sheet' }, true)).toThrow(
    'GOOGLE_DEV_SPREADSHEET_ID'
  );
  expect(() => spreadsheetId({ GOOGLE_SPREADSHEET_ID: 'https://secret.invalid' }, false)).toThrow(
    'Missing or invalid GOOGLE_SPREADSHEET_ID'
  );
});

it.each([
  ['2026-03-28T23:30:00Z', '2026-03-29'],
  ['2026-10-24T22:30:00Z', '2026-10-25'],
  ['2026-10-25T23:30:00Z', '2026-10-26'],
])('uses the Rome day across midnight and daylight-saving changes: %s', (date, expected) => {
  expect(romeDay(new Date(date))).toBe(expected);
});

it('plans context archival offline while protecting cursors, partial batches and invalid payloads', () => {
  const now = Date.now();
  const expired = {
    ...createTvContext(7, { chat: 10, imdb: 'tt1234567', season: 3 }),
    expiresAt: now - 1,
  };
  const partial = {
    ...expired,
    id: 'partial',
    done: [1],
    goals: [1, 2].map((season) => ({
      season,
      goal: newGoal({
        user: '7',
        chat: 10,
        episodes: [1],
        language: 'any',
        generic: false,
        source: 'manual',
        observedAt: new Date().toISOString(),
      }),
    })),
  };
  const legacy = {
    ...seasonContext(10, seasonIntent('tt1234567', 3, { status: 'absent' })),
    expiresAt: now - 1,
  };
  const input = contextSnapshot({
    season_contexts: [
      {
        token: legacy.token,
        chat_id: '10',
        expires_at: new Date(legacy.expiresAt).toISOString(),
        payload: JSON.stringify(legacy),
      },
    ],
    series_request_batches: [expired, partial, { id: 'cursor', kind: 'cursor', after: 'tt1234567' }]
      .map((item) => ({ id: item.id, payload: JSON.stringify(item) }))
      .concat([{ id: 'bad', payload: '{' }]),
  });
  const before = JSON.stringify(input);
  const plan = planContextMaintenance(input, now);
  expect(plan.tables.map((table) => table.archive.length)).toEqual([1, 1]);
  expect(plan.tables[1].retain.map((item) => item.reason)).toEqual([
    'protect-partial-batch',
    'retain-cursor',
    'protect-invalid',
  ]);
  expect(plan.sourceHash).toMatch(/^[a-f0-9]{64}$/);
  expect(JSON.stringify(input)).toBe(before);
  expect(() => contextSnapshot([])).toThrow('exported');
});
