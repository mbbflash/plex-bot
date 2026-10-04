import {
  acceptedSeasonIntents,
  compareSeasonIntent,
  mergeSeasonIntent,
  parseSeasonContext,
  seasonContext,
  seasonIntent,
  seasonIntentCovered,
} from '../src/domain/season-intent';
import { seasonJoinUpdate } from '../src/domain/season-join';
import { library, range, IMDB } from './support/present-series';
import type { AvailabilityResult } from '../src/domain/plex-availability';

const present = (episodes: number[], season = 1): AvailabilityResult => ({
  status: 'present',
  entries: [library('a', { [season]: episodes })],
});
const intent = (episodes: number[]) => seasonIntent(IMDB, 1, present(episodes));

it.each([
  [[1, 2, 3, 5], range(1, 5), 'satisfied'],
  [[1, 2, 3, 5, 7], [1, 2, 3, 4, 5, 7], 'changed'],
  [range(1, 7), range(1, 8), 'changed'],
  [[1, 3, 4], [1, 3, 4], 'stable'],
  [[1, 3, 4], [1, 3, 4, 6], 'changed'],
  [[1, 3, 4], [1, 3, 4, 5], 'stable'],
])('compares semantic episode needs %j -> %j', (before, after, expected) => {
  expect(compareSeasonIntent(intent(before as number[]), present(after as number[]))).toBe(
    expected
  );
});

it('requires reconfirmation when an absent season appears and a generic need becomes specific', () => {
  const absent = seasonIntent(IMDB, 1, { status: 'absent' });
  const unknown = seasonIntent(IMDB, 1, { status: 'unknown', reason: 'timeout' });
  expect(compareSeasonIntent(absent, present([1]))).toBe('changed');
  expect(compareSeasonIntent(unknown, present([1]))).toBe('changed');
  expect(compareSeasonIntent(unknown, { status: 'absent' })).toBe('changed');
});

it('keeps the original need when final coverage is unknown or unnumbered', () => {
  const selected = intent([1, 3]);
  expect(compareSeasonIntent(selected, { status: 'unknown', reason: 'timeout' })).toBe('stable');
  expect(compareSeasonIntent(selected, present([]))).toBe('stable');
});

it('preserves all holes beyond the visual limit and supports S00', () => {
  const selected = seasonIntent(IMDB, 0, present([30], 0));
  expect(selected.missing).toEqual(range(1, 29));
  const context = seasonContext(10, selected);
  expect(parseSeasonContext(JSON.stringify(context))).toEqual(context);
  expect(Buffer.byteLength(`sr:${context.token}`)).toBeLessThanOrEqual(64);
});

it('ignores library and date changes when the same need remains', () => {
  const selected = intent([1, 3]);
  const result: AvailabilityResult = {
    status: 'present',
    entries: [library('another', { 1: [3, 1] })],
  };
  expect(compareSeasonIntent(selected, result)).toBe('stable');
});

it('joins covered subsets with their own users and preserves the accepted snapshot', () => {
  const first = intent([1, 3, 5]);
  const subset = intent([1, 2, 3, 5]);
  let cell = mergeSeasonIntent(undefined, first, '7');
  expect(seasonIntentCovered(cell, subset)).toBe(true);
  cell = mergeSeasonIntent(cell, subset, '8');
  cell = mergeSeasonIntent(cell, first, '7');
  expect(acceptedSeasonIntents(cell)).toEqual([
    { intent: first, users: ['7'] },
    { intent: subset, users: ['8'] },
  ]);
});

it('requires exact-instance consent for new needs and preserves generic legacy users', () => {
  const selected = intent(range(1, 8));
  const context = seasonContext(10, selected);
  const row = {
    request_id: 'instance',
    id: IMDB,
    season: 1,
    users: '7',
    madeby: 'alice',
    timestamp: '2026-10-01',
  };
  const join = { context, coverage: 'current', observedAt: '2026-10-04' };
  expect(() => seasonJoinUpdate(row, join, '8')).toThrow('consent');
  context.requestId = 'another';
  expect(() => seasonJoinUpdate(row, join, '8')).toThrow('consent');
  context.requestId = 'instance';
  const updated = seasonJoinUpdate(row, join, '8');
  const needs = acceptedSeasonIntents(updated.season_intents);
  expect(needs[0].intent.label).toContain('generica legacy');
  expect(needs.map((need) => need.users)).toEqual([['7'], ['8']]);
});

it('fails closed on malformed durable intentions and contexts', () => {
  expect(() => acceptedSeasonIntents('{broken')).toThrow();
  expect(() => acceptedSeasonIntents('[{}]')).toThrow();
  expect(() =>
    parseSeasonContext(
      JSON.stringify({ ...seasonContext(10, intent([1, 3])), intent: { kind: 'guessed' } })
    )
  ).toThrow();
});
