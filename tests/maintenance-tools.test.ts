import { ExpiringCache } from '../src/domain/expiring-cache';
import { spreadsheetId } from '../src/config/spreadsheet';
import { contextDisposition } from '../src/domain/context-maintenance';
import { createTvContext } from '../src/bot/tv-common';
import { newGoal } from '../src/domain/episode-goals';
import { romeDay } from '../src/domain/calendar-day';
import { seasonContext, seasonIntent } from '../src/domain/season-intent';
import { ImdbAdapter } from '../src/infrastructure/imdb';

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
  const client = jest.fn(async () => ({ id: 'tt1234567', name: 'Title', type: 'feature' }));
  const adapter = new ImdbAdapter(client, 100, () => new Date(time));
  await adapter.find('tt1234567', 'movie');
  time += 24 * 60 * 60_000;
  expect(adapter.cached('tt1234567', 'movie')).toBeUndefined();
  await adapter.find('tt1234567', 'movie');
  expect(client).toHaveBeenCalledTimes(2);
});

it('accepts only the bare identifier of the spreadsheet', () => {
  expect(spreadsheetId({ GOOGLE_SPREADSHEET_ID: ' the-copy ' })).toBe('the-copy');
  expect(() => spreadsheetId({ GOOGLE_SPREADSHEET_ID: 'https://secret.invalid' })).toThrow(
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

it('removes only expired choices, never cursors, partial batches or invalid payloads', () => {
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
  const season = {
    token: legacy.token,
    chat_id: '10',
    expires_at: new Date(legacy.expiresAt).toISOString(),
    payload: JSON.stringify(legacy),
  };
  expect(contextDisposition('season_contexts', season, now)).toBe('archive-expired');
  expect(contextDisposition('season_contexts', { ...season, chat_id: '11' }, now)).toBe(
    'protect-inconsistent'
  );
  const cursor = { id: 'cursor', kind: 'cursor', after: 'tt1234567' };
  const live = { ...expired, expiresAt: now + 1 };
  const batches = [expired, live, partial, cursor].map((item) => ({
    id: item.id,
    payload: JSON.stringify(item),
  }));
  expect(
    [...batches, { id: 'bad', payload: '{' }].map((row) =>
      contextDisposition('series_request_batches', row, now)
    )
  ).toEqual([
    'archive-expired',
    'retain-valid',
    'protect-partial-batch',
    'retain-cursor',
    'protect-invalid',
  ]);
});
