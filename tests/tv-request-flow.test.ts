import { goalsFromCell, newGoal } from '../src/domain/episode-goals';
import { createTvContext, saveTvState } from '../src/bot/tv-common';
import { confirmTvRequest } from '../src/bot/tv-request';
import { persistGoalProgress, reconcileTvRequest } from '../src/bot/tv-progress';
import { library, range, IMDB, callbackData, labels } from './support/present-series';
import { tvHarness } from './support/tv-flow';
const goal = (user = '7', episodes = [7, 8], language: 'it' | 'any' = 'any') =>
  newGoal({
    user,
    chat: 10,
    episodes,
    language,
    generic: false,
    source: 'manual',
    observedAt: new Date().toISOString(),
  });
const context = (user = 7, episodes = [7, 8]) => {
  const ctx = createTvContext(user, {
    chat: 10,
    imdb: IMDB,
    season: 3,
  });
  ctx.goals = [
    {
      season: 3,
      goal: goal(String(user), episodes),
    },
  ];
  return ctx;
};
const present = (episodes: number[]) => ({
  status: 'present' as const,
  entries: [
    library('tv', {
      3: episodes,
    }),
  ],
});
it('offers only current and known next season, with quiet edited navigation', async () => {
  const h = tvHarness();
  await h.click(`sc:${IMDB}`);
  const call = h.methods.editMessageText.mock.calls.at(-1)!;
  expect(labels(call[3])).toEqual([
    'Aggiorna S03',
    'Segui S04 · uscite da verificare',
    'Altre opzioni',
  ]);
  expect(callbackData(call[3]).join(' ')).not.toContain(':5');
  expect(call[3]).toMatchObject({
    link_preview_options: {
      is_disabled: true,
    },
  });
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
});
it('requests E07–E08 with one confirmation and a single final Plex recheck, without expansion', async () => {
  const h = tvHarness();
  await h.click(`tv:update:${IMDB}:3`);
  const ctx = h.contexts()[0];
  expect(ctx.goals[0].goal.episodes).toEqual([7, 8]);
  await h.click(`tl:${ctx.id}`);
  h.plex.find.mockResolvedValue(present([1, 2, 3, 4, 5, 6, 7, 9]));
  h.plex.find.mockClear();
  await h.click(`tc:${ctx.id}`);
  expect(h.plex.find).toHaveBeenCalledTimes(1);
  expect(h.records).toHaveLength(1);
  const row = await h.store.getRow({
    request_id: h.records[0].request_id,
  });
  expect(goalsFromCell(row?.episode_goals)[0]).toMatchObject({
    episodes: [7, 8],
    satisfied: [7],
  });
  const texts = h.methods.editMessageText.mock.calls.map((call) => call[2]).join('\n');
  expect(texts).not.toContain('prima controllo');
  expect(texts).not.toContain('Vuoi aggiungerla');
  await h.click(`tc:${ctx.id}`);
  expect(h.records).toHaveLength(1);
  expect(await h.store.listTvState!('series_follows')).toEqual([]);
});
it('joins different finite goals into one season record and reflects personal progress', async () => {
  const h = tvHarness();
  await confirmTvRequest(h.deps, context(7, [7]), 'alice');
  await confirmTvRequest(h.deps, context(8, [7, 8]), 'bob');
  expect(h.records).toHaveLength(1);
  let row = (await h.store.getRow({
    request_id: h.records[0].request_id,
  }))!;
  expect(goalsFromCell(row.episode_goals)).toHaveLength(2);
  row = await reconcileTvRequest(h.deps, row, present([7]));
  expect(row.status).toBe('');
  expect(goalsFromCell(row.episode_goals).map((item) => item.status)).toEqual([
    'satisfied',
    'active',
  ]);
  const before = row.episode_events;
  await reconcileTvRequest(h.deps, row, present([7]));
  expect(row.episode_events).toBe(before);
  row = await reconcileTvRequest(h.deps, row, present([7, 8]));
  expect(row.status).toBe('completata');
  await confirmTvRequest(h.deps, context(7, [9]), 'alice');
  expect(h.records).toHaveLength(2);
});
it('creates no record when all chosen any-language episodes arrive before confirmation', async () => {
  const h = tvHarness();
  h.plex.find.mockResolvedValue(present(range(1, 8)));
  await confirmTvRequest(h.deps, context(), 'alice');
  expect(h.records).toHaveLength(0);
});
it('resumes a partially saved batch across reconstructed contexts without duplicates', async () => {
  const h = tvHarness(),
    ctx = context();
  ctx.goals.push({
    season: 2,
    goal: goal('7', [1]),
  });
  await saveTvState(h.deps, 'series_request_batches', ctx);
  const save = h.store.saveRequest.getMockImplementation()!;
  h.store.saveRequest.mockImplementationOnce(save).mockRejectedValueOnce(new Error('offline'));
  await confirmTvRequest(h.deps, ctx, 'alice');
  expect(h.records).toHaveLength(1);
  expect(h.contexts()[0].done).toEqual([3]);
  await h.click(`tc:${ctx.id}`);
  expect(h.records).toHaveLength(2);
  expect(h.contexts()[0].consumed).toBe(true);
});
it('replays a committed request when recording batch progress previously failed', async () => {
  const h = tvHarness(),
    ctx = context();
  await saveTvState(h.deps, 'series_request_batches', ctx);
  jest.mocked(h.store.putTvState!).mockRejectedValueOnce(new Error('unknown save'));
  await confirmTvRequest(h.deps, ctx, 'alice');
  expect(h.records).toHaveLength(1);
  await h.click(`tc:${ctx.id}`);
  expect(h.records).toHaveLength(1);
  expect(goalsFromCell(h.records[0].episode_goals)).toHaveLength(1);
});
it('registers finite whole-series sets without including specials or future seasons', async () => {
  const h = tvHarness();
  await h.click(`tv:whole:${IMDB}`);
  const ctx = h.contexts()[0];
  expect(ctx.goals.map((item) => item.season)).toEqual([1, 2, 3]);
  expect(ctx.goals.every((item) => item.goal.episodes.length === 8)).toBe(true);
});
it('pauses and denies objectives independently from delivery state', async () => {
  const h = tvHarness();
  await confirmTvRequest(h.deps, context(), 'alice');
  let row = (await h.store.getRow({
    request_id: h.records[0].request_id,
  }))!;
  row = await persistGoalProgress(h.deps, row, (item) => {
    item.status = 'paused';
  });
  expect(row.status).toBe('attesa');
  row = await persistGoalProgress(h.deps, row, (item) => {
    item.status = 'denied';
  });
  expect(row.status).toBe('declinata');
});
it('keeps offline generic whole-series requests explicit and idempotent', async () => {
  const h = tvHarness();
  h.catalog.series.mockResolvedValue(undefined as never);
  await h.click(`tv:whole:${IMDB}`);
  expect(labels(h.methods.editMessageText.mock.calls.at(-1)![3])).toContain(
    'Richiesta generica intera serie'
  );
  await h.click(`tv:generic-series:${IMDB}`);
  const ctx = h.contexts().at(-1)!;
  expect(ctx.mode).toBe('whole-generic');
  await h.click(`tc:${ctx.id}`);
  await h.click(`tc:${ctx.id}`);
  expect(h.records).toHaveLength(1);
  expect(h.records[0].season).toBeUndefined();
  expect(h.records[0].log_kind).toContain('non verificato');
  expect(await h.store.listTvState!('series_follows')).toEqual([]);
});
it('keeps a Plex outage distinct from absence while preserving explicit selections', async () => {
  const h = tvHarness();
  h.plex.find.mockResolvedValue({
    status: 'unknown',
    reason: 'network',
  });
  await confirmTvRequest(h.deps, context(), 'alice');
  expect(h.records).toHaveLength(1);
  expect(h.records[0].log_coverage).toBe('Non verificabile');
  expect(goalsFromCell(h.records[0].episode_goals)[0].episodes).toEqual([7, 8]);
});
it('keeps completed objectives durable while retrying a failed canonical panel refresh', async () => {
  const h = tvHarness();
  await confirmTvRequest(h.deps, context(), 'alice');
  const row = (await h.store.getRow({
    request_id: h.records[0].request_id,
  }))!;
  h.methods.editMessageText.mockRejectedValueOnce(new Error('Telegram offline'));
  const changed = await reconcileTvRequest(h.deps, row, present([7, 8]));
  expect(changed.status).toBe('completata');
  expect(changed.delivery_status).toBe('pending');
  expect(JSON.parse(changed.episode_events!)).toHaveLength(1);
});
it('does not offer S02 as a shortcut when there are no regular Plex seasons', async () => {
  const h = tvHarness();
  h.plex.find.mockResolvedValue({
    status: 'present',
    entries: [
      library('tv', {
        0: [1, 2],
      }),
    ],
  });
  await h.click(`sc:${IMDB}`);
  expect(labels(h.methods.editMessageText.mock.calls.at(-1)![3])).toEqual([
    'Richiedi S01',
    'Altre opzioni',
  ]);
});
