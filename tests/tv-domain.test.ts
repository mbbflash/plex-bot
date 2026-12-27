import { validAirDate } from '../src/domain/calendar-day';
import { goalsCell, newGoal, parseEpisodes, personalRequest } from '../src/domain/episode-goals';
import { parseTvState } from '../src/domain/tv-state';
import { createTvContext, tvButton } from '../src/bot/tv-common';
import { IMDB } from './support/present-series';
const now = new Date('2026-10-05T10:00:00Z');
it('rejects a day that does not exist', () => {
  expect(validAirDate('2026-02-30')).toBe(false);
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
