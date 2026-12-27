import { newSeriesRound, NOTICES_PER_PASS, SERIES_PER_PASS } from '../src/bot/tv-recovery';
import { goalsCell, newGoal } from '../src/domain/episode-goals';
import type { SeriesFollow } from '../src/domain/tv-state';
import { follow } from './support/follow-and-report';
import { library } from './support/present-series';
import { recoverTvSeries } from './support/recover-series';
import { tvHarness } from './support/tv-flow';

type Harness = ReturnType<typeof tvHarness>;
const HALF_HOUR = 30 * 60_000;
const imdb = (index: number) => `tt${String(index).padStart(7, '0')}`;
const present = (...episodes: number[]) => ({
  status: 'present' as const,
  entries: [library('tv', { 3: episodes })],
});
const openSeason = (h: Harness, id: string, language: 'it' | 'any') =>
  h.store.saveRequest({
    request_id: `r-${id}`,
    id,
    season: 3,
    users: '7',
    madeby: '7',
    timestamp: new Date().toISOString(),
    status: '',
    delivery_status: 'delivered',
    episode_goals: goalsCell([
      newGoal({
        user: '7',
        chat: 7,
        episodes: [9],
        generic: false,
        language,
        source: 'manual',
        observedAt: new Date().toISOString(),
      }),
    ]),
  });
const checked = (h: Harness) => h.plex.find.mock.calls.map(([id]) => id);
/** Come il Durable Object: ripete finché resta qualcosa. */
const wholeRound = async (h: Harness) => {
  const round = newSeriesRound();
  let passes = 1;
  while (await recoverTvSeries(h.deps, undefined, round)) {
    passes += 1;
  }
  return passes;
};

let now = 1_800_000_000_000;
beforeEach(() => jest.spyOn(Date, 'now').mockImplementation(() => now));
afterEach(() => jest.restoreAllMocks());

it('checks a followed series at every round, whatever else is open', async () => {
  const h = tvHarness();
  for (let index = 1; index <= 10; index += 1) {
    await openSeason(h, imdb(index), 'it');
  }
  await follow(h, { imdb: imdb(99) });
  h.plex.find.mockClear();
  for (let round = 1; round <= 3; round += 1) {
    now += HALF_HOUR;
    await wholeRound(h);
    expect(checked(h)).toEqual(Array.from({ length: round }, () => imdb(99)));
  }
});

it('splits many series into small executions and visits each once', async () => {
  const h = tvHarness();
  const ids = Array.from({ length: SERIES_PER_PASS * 2 + 2 }, (_, index) => imdb(index + 1));
  for (const id of ids) {
    await openSeason(h, id, 'any');
  }
  h.plex.find.mockClear().mockResolvedValue({ status: 'absent' });
  expect(await wholeRound(h)).toBe(3);
  expect(checked(h)).toEqual(ids);
  expect(h.plex.find).toHaveBeenLastCalledWith(ids.at(-1), 'series', { skipRecent: true });
});

it('tells every follower once, even when they do not fit in one execution', async () => {
  const h = tvHarness();
  const people = NOTICES_PER_PASS + 5;
  for (let user = 1; user <= people; user += 1) {
    await follow(h, { imdb: imdb(1), user: String(user), chat: user });
  }
  now += HALF_HOUR;
  h.methods.sendMessage.mockClear();
  h.plex.find.mockResolvedValue(present(1, 2, 3, 4, 5, 6, 7));
  const round = newSeriesRound();
  expect(await recoverTvSeries(h.deps, undefined, round)).toBe(true);
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(NOTICES_PER_PASS);
  expect(await recoverTvSeries(h.deps, undefined, round)).toBe(false);
  const chats = h.methods.sendMessage.mock.calls.map(([chat]) => chat);
  expect(new Set(chats).size).toBe(people);
  expect(chats).toHaveLength(people);
});

it('survives an unreadable request', async () => {
  const h = tvHarness();
  const logging = jest.spyOn(console, 'error').mockImplementation(() => {});
  await h.store.saveRequest({
    request_id: 'broken',
    id: imdb(1),
    season: 3,
    users: '7',
    madeby: '7',
    timestamp: new Date().toISOString(),
    status: '',
    episode_goals: '{',
  });
  await follow(h, { imdb: imdb(2) });
  now += HALF_HOUR;
  await wholeRound(h);
  const [state] = [...h.states.get('series_follows')!.values()] as SeriesFollow[];
  expect(state.nextCheck).toBeGreaterThan(now);
  expect(logging).toHaveBeenCalledTimes(1);
});

// Dalla stagione seguita in poi.
const onPlex = (seasons: Record<number, number[]>) => ({
  status: 'present' as const,
  entries: [library('tv', seasons)],
});
/** Un giro con questa libreria; restituisce gli avvisi mandati. */
const roundWith = async (h: Harness, seasons: Record<number, number[]>) => {
  now += HALF_HOUR;
  h.methods.sendMessage.mockClear();
  h.plex.find.mockResolvedValue(onPlex(seasons));
  await wholeRound(h);
  return h.methods.sendMessage.mock.calls.map(([, text]) => text);
};
const active = (h: Harness) =>
  ([...h.states.get('series_follows')!.values()] as SeriesFollow[])
    .filter((item) => item.active)
    .map(({ season }) => season);
const following = async () => {
  const h = tvHarness();
  await follow(h, { title: 'Lost' });
  await follow(h, { title: 'Lost', season: 4, seen: [] });
  return h;
};
const third = [1, 2, 3, 4, 5, 6];

it('keeps telling about the seasons after the one that was followed, once each', async () => {
  const h = await following();
  expect(await roundWith(h, { 3: third })).toEqual([]);
  expect(active(h)).toEqual([3, 4]);
  expect(await roundWith(h, { 3: third, 4: [1] })).toEqual([
    expect.stringContaining('stagione 4 di Lost'),
  ]);
  expect(active(h)).toEqual([3, 4, 5]);
  expect(await roundWith(h, { 3: third, 4: [1], 5: [1, 2] })).toEqual([
    expect.stringContaining('stagione 5 di Lost'),
  ]);
  expect(await roundWith(h, { 3: third, 4: [1], 5: [1, 2] })).toEqual([]);
  expect(active(h)).toEqual([3, 4, 5, 6]);
});

it('tells about two seasons that arrive together', async () => {
  const h = await following();
  const seasons = { 3: third, 4: [1], 5: [1] };
  const told = [...(await roundWith(h, seasons)), ...(await roundWith(h, seasons))];
  expect(told).toEqual([
    expect.stringContaining('stagione 4 di Lost'),
    expect.stringContaining('stagione 5 di Lost'),
  ]);
});

it('starts from what is already there for who was left behind', async () => {
  const h = tvHarness();
  await follow(h, { title: 'Lost' });
  const seasons = { 3: third, 4: [1], 5: [1] };
  expect(await roundWith(h, seasons)).toEqual([]);
  expect(await roundWith(h, seasons)).toEqual([]);
  expect(active(h)).toEqual([3, 5, 6]);
  expect(await roundWith(h, { ...seasons, 5: [1, 2] })).toHaveLength(1);
});

it('adds no seasons for who stopped following or lost access', async () => {
  const h = tvHarness();
  await follow(h, { active: false });
  await follow(h, { user: '8', chat: 8 });
  h.deps.excluded = async (user) => user === '8';
  expect(await roundWith(h, { 3: third, 4: [1] })).toEqual([]);
  expect(active(h)).toEqual([]);
  expect(h.states.get('series_follows')!.size).toBe(2);
});
