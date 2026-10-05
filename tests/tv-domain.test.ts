import { episodeCoverage, releasedEpisodes, romeDay, validAirDate } from '../src/domain/tv-catalog';
import { goalsCell, newGoal, parseEpisodes, personalRequest } from '../src/domain/episode-goals';
import { parseTvState } from '../src/domain/tv-state';
import { createTvContext, tvButton } from '../src/bot/tv-common';
import { library, range, IMDB } from './support/present-series';
import { sampleCatalog } from './support/tv-flow';
const now = new Date('2026-10-05T10:00:00Z');
const catalog = () => ({ ...sampleCatalog(), observedAt: now.toISOString() });
it('finds missing final episodes and holes across the union of libraries', () => {
  expect(
    episodeCoverage(
      { status: 'present', entries: [library('a', { 3: [1, 2, 4] }), library('b', { 3: [5, 6] })] },
      3,
      catalog(),
      now
    )
  ).toEqual({ present: [1, 2, 4, 5, 6], missing: [3, 7, 8], status: 'missing' });
  expect(
    episodeCoverage(
      { status: 'present', entries: [library('a', { 3: range(1, 6) })] },
      3,
      catalog(),
      now
    ).missing
  ).toEqual([7, 8]);
});
it('does not infer conclusion from a contiguous Plex range', () => {
  expect(
    episodeCoverage(
      { status: 'present', entries: [library('a', { 3: range(1, 8) })] },
      3,
      catalog(),
      now
    ).status
  ).toBe('current');
  expect(
    episodeCoverage(
      { status: 'present', entries: [library('a', { 3: range(1, 8) })] },
      3,
      { ...catalog(), concluded: true },
      now
    ).status
  ).toBe('complete');
});
it('uses Rome dates and excludes unknown, future and today releases', () => {
  expect(romeDay(new Date('2026-10-04T23:00:00Z'))).toBe('2026-10-05');
  expect(
    releasedEpisodes(
      {
        ...catalog(),
        episodes: [
          { episode: 1, airDate: '2026-10-04' },
          { episode: 2, airDate: '2026-10-05' },
          { episode: 3, airDate: '2026-10-06' },
          { episode: 4 },
        ],
      },
      now
    )
  ).toEqual([1]);
  expect(validAirDate('2026-02-30')).toBe(false);
});
it.each(['offline', 'stale', 'mismatch', 'invalid-date'])('retains uncertainty for %s', (type) => {
  const result = episodeCoverage(
    type === 'offline'
      ? { status: 'unknown', reason: 'network' }
      : { status: 'present', entries: [library('a', { 3: type === 'mismatch' ? [99] : [1] })] },
    3,
    {
      ...catalog(),
      observedAt:
        type === 'stale'
          ? '2026-10-04T00:00:00Z'
          : type === 'invalid-date'
            ? 'invalid'
            : now.toISOString(),
    },
    now
  );
  expect(result.status).toBe('unknown');
  expect(result.missing).toBeUndefined();
});
it.each(['0', '8-7', '1-201', '10001', '7,x', ''])(
  'rejects invalid episode selections %s',
  (text) => expect(parseEpisodes(text)).toBeUndefined()
);
it('normalizes exact selections without losing holes', () =>
  expect(parseEpisodes('E2, 5, E7–E8, 7')).toEqual([2, 5, 7, 8]));
it('preserves personal satisfaction without closing another user goal', () => {
  const a = {
    ...newGoal({
      user: '7',
      chat: 10,
      episodes: [7],
      generic: false,
      language: 'any',
      source: 'manual',
      observedAt: now.toISOString(),
    }),
    status: 'satisfied' as const,
    satisfied: [7],
  };
  const b = { ...a, id: 'b', user: '8', episodes: [7, 8], status: 'active' as const };
  const request = {
    id: IMDB,
    madeby: 'alice',
    users: '7&8',
    timestamp: now.toISOString(),
    status: '' as const,
    episode_goals: goalsCell([a, b]),
  };
  expect(personalRequest(request, '7').status).toBe('completata');
  expect(personalRequest(request, '8').status).toBe('');
});
it('rejects malformed and cross-user persisted contexts and oversized callback data', () => {
  const context = createTvContext(7, { chat: 10, imdb: IMDB, season: 3 });
  context.goals = [
    {
      season: 3,
      goal: newGoal({
        user: '8',
        chat: 10,
        episodes: [7],
        language: 'any',
        generic: false,
        source: 'manual',
        observedAt: now.toISOString(),
      }),
    },
  ];
  expect(() => parseTvState(JSON.stringify(context))).toThrow();
  expect(() => tvButton('x', 'x'.repeat(65))).toThrow();
  expect(() => goalsCell([{ ...context.goals[0].goal, satisfied: [8] }])).toThrow();
});
