import { assertCanFollow, assertCanReport, assertCanRequest } from '../src/bot/user-limits';
import { goalsFromCell, mergeGoal, newGoal, personalRequest } from '../src/domain/episode-goals';
import {
  keepsRequestActions,
  requestActions,
  withRequestAction,
} from '../src/domain/request-actions';
import type { RequestRecord } from '../src/domain/request';
import type { ContentIssue, SeriesFollow } from '../src/domain/tv-state';
import {
  MAX_DAILY_REQUESTS,
  MAX_FOLLOWS,
  MAX_OPEN_ISSUES,
  MAX_OPEN_REQUESTS,
  UserLimitError,
} from '../src/domain/user-limits';
import { ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { film } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const record = (index: number, update: Partial<RequestRecord> = {}): RequestRecord => ({
  request_id: `r${index}`,
  id: `tt${1_000_000 + index}`,
  madeby: 'anna',
  users: String(ANNA),
  timestamp: new Date().toISOString(),
  ...update,
});
const many = (count: number, update?: Partial<RequestRecord>) =>
  Array.from({ length: count }, (_, index) => record(index, update));
const store = (rows: RequestRecord[]) =>
  ({ store: { getRowsByUser: async () => rows } }) as unknown as Parameters<
    typeof assertCanRequest
  >[0];

it('stops too many open or daily requests, not the ordinary ones', async () => {
  const old = '2026-01-01T00:00:00.000Z';
  await expect(
    assertCanRequest(store(many(MAX_OPEN_REQUESTS - 1, { timestamp: old })), ANNA)
  ).resolves.toBeUndefined();
  await expect(
    assertCanRequest(store(many(MAX_OPEN_REQUESTS, { timestamp: old })), ANNA)
  ).rejects.toThrow('richieste aperte');
  const cancelled = { status: 'annullata' } as const;
  await expect(assertCanRequest(store(many(MAX_DAILY_REQUESTS, cancelled)), ANNA)).rejects.toThrow(
    'Riprova domani'
  );
  // Le richieste aperte da altri, a cui ci si è solo uniti, non contano come nuove.
  await expect(
    assertCanRequest(
      store(many(MAX_DAILY_REQUESTS, { ...cancelled, users: `${BRUNO}&${ANNA}` })),
      ANNA
    )
  ).resolves.toBeUndefined();
});

it('limits follows and reports for each person', () => {
  const follows = Array.from({ length: MAX_FOLLOWS }, () => ({}) as SeriesFollow);
  expect(() => assertCanFollow(follows.slice(1), 1)).not.toThrow();
  expect(() => assertCanFollow(follows, 1)).toThrow(UserLimitError);
  const issues = Array.from(
    { length: MAX_OPEN_ISSUES },
    () => ({ status: 'active', users: [{ user: '7', chat: 7 }] }) as ContentIssue
  );
  expect(() => assertCanReport(issues, '8')).not.toThrow();
  expect(() => assertCanReport(issues, '7')).toThrow(UserLimitError);
});

it('explains the limit in the chat instead of failing', async () => {
  const chat = askBot();
  await chat.seed('requests', ...many(MAX_OPEN_REQUESTS));
  chat.world.matches = [film()];
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  expect(chat.last().text).toContain('richieste aperte');
  expect(chat.buttons()).toEqual(['Le mie richieste', '🏠 Torna all’inizio']);
  expect(chat.requests).toHaveLength(MAX_OPEN_REQUESTS);
  expect(chat.screen.filter((item) => item.chat.id === LOG)).toHaveLength(0);
});

it('bounds the action history without losing the recent ones', () => {
  let cell: string | undefined;
  for (let index = 0; index < 250; index++) {
    const next = withRequestAction(cell, `action-${index}`);
    expect(keepsRequestActions(cell, next)).toBe(true);
    cell = next;
  }
  expect(requestActions(cell)).toHaveLength(200);
  expect(requestActions(cell).at(-1)).toBe('action-249');
  expect(keepsRequestActions(cell, JSON.stringify(['action-249']))).toBe(false);
});

const goal = (user: string, episodes: number[], language: 'it' | 'any' = 'it') =>
  newGoal({
    user,
    chat: 1,
    episodes,
    language,
    generic: false,
    source: 'manual',
    observedAt: '2026-12-01T00:00:00.000Z',
  });

it('merges the goals of one person and leaves room for the others', () => {
  let cell: string | undefined;
  for (let episode = 1; episode <= 10; episode++) {
    cell = mergeGoal(cell, goal('7', [episode]));
  }
  const goals = goalsFromCell(cell);
  expect(goals).toHaveLength(4);
  expect(goals.flatMap((item) => item.episodes).toSorted((a, b) => a - b)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  ]);
  expect(goalsFromCell(mergeGoal(cell, goal('8', [1])))).toHaveLength(5);
  expect(() => mergeGoal(cell, goal('7', [11], 'any'))).toThrow(UserLimitError);
  const wide = Array.from({ length: 200 }, (_, index) => index + 1);
  expect(() =>
    mergeGoal(
      cell,
      goal(
        '7',
        wide.map((episode) => episode + 500)
      )
    )
  ).toThrow(UserLimitError);
});

it('never shows the episodes chosen by someone else', () => {
  const request = record(1, { users: '7&8', episode_goals: mergeGoal(undefined, goal('8', [3])) });
  expect(personalRequest(request, '7').episode_goals).toBeUndefined();
  expect(goalsFromCell(personalRequest(request, '8').episode_goals)).toHaveLength(1);
});
