import { confirmTvFollow } from '../src/bot/tv-follow';
import { confirmTvIssue, handleTvIssueAdmin } from '../src/bot/tv-issues';
import { reconcileTvFollow } from '../src/bot/tv-progress';
import { recoverTvSeries } from './support/recover-series';
import { deliverTvEvents, notification } from '../src/bot/tv-notifications';
import { createTvContext, saveTvState } from '../src/bot/tv-common';
import type { SeriesFollow, ContentIssue } from '../src/domain/tv-state';
import { newGoal } from '../src/domain/episode-goals';
import { tvHarness } from './support/tv-flow';
import { IMDB, library, range, query } from './support/present-series';
const present = (episodes: number[]) => ({
  status: 'present' as const,
  entries: [
    library('tv', {
      3: episodes,
    }),
  ],
});
const firstFollow = (h: ReturnType<typeof tvHarness>) =>
  [...h.states.get('series_follows')!.values()][0] as SeriesFollow;
const firstIssue = (h: ReturnType<typeof tvHarness>) =>
  [...h.states.get('content_issues')!.values()][0] as ContentIssue;
it('follows with an initial baseline, groups fresh episodes and keeps silent on unchanged availability', async () => {
  const h = tvHarness(),
    ctx = createTvContext(7, {
      chat: 10,
      imdb: IMDB,
      season: 3,
      mode: 'follow',
    });
  await confirmTvFollow(h.deps, ctx);
  expect(h.records).toHaveLength(0);
  const follow = firstFollow(h);
  expect(follow.seen).toEqual(range(1, 6));
  h.methods.sendMessage.mockClear();
  await reconcileTvFollow(h.deps, follow, present(range(1, 8)));
  expect(follow.events).toHaveLength(1);
  expect(h.methods.sendMessage.mock.calls.filter((call) => call[0] === 10)).toHaveLength(1);
  await reconcileTvFollow(h.deps, follow, present(range(1, 8)));
  expect(follow.events).toHaveLength(1);
  expect(h.methods.sendMessage.mock.calls.filter((call) => call[0] === 10)).toHaveLength(1);
  await h.click(`tu:${follow.id}`, 8);
  expect(firstFollow(h).active).toBe(true);
  h.deps.tvFlowEnabled = false;
  await h.click(`tu:${follow.id}`);
  expect(firstFollow(h).active).toBe(false);
});
it('does not notify a retroactive burst when the first known baseline follows provider outage', async () => {
  const h = tvHarness();
  h.plex.find.mockResolvedValue({
    status: 'unknown',
    reason: 'network',
  });
  const ctx = createTvContext(7, {
    chat: 10,
    imdb: IMDB,
    season: 3,
    mode: 'follow',
  });
  await confirmTvFollow(h.deps, ctx);
  const follow = firstFollow(h);
  expect(follow.baselineKnown).toBe(false);
  await reconcileTvFollow(h.deps, follow, present(range(1, 8)));
  expect(follow.events).toEqual([]);
  await reconcileTvFollow(h.deps, follow, present(range(1, 9)));
  expect(follow.events[0].text).toContain('E09');
});
it('retains pending events across send failure and disables a follow on Telegram 403', async () => {
  const h = tvHarness();
  await confirmTvFollow(
    h.deps,
    createTvContext(7, {
      chat: 10,
      imdb: IMDB,
      season: 3,
      mode: 'follow',
    })
  );
  const follow = firstFollow(h);
  h.methods.sendMessage.mockRejectedValueOnce({
    error_code: 403,
  });
  await reconcileTvFollow(h.deps, follow, present([7]));
  expect(firstFollow(h).active).toBe(false);
  expect(firstFollow(h).events[0]).toMatchObject({
    failed: true,
    attempts: 1,
  });
});
it('persists attempts before send and bounds an unknown outcome at five attempts', async () => {
  const h = tvHarness(),
    events = [notification(10, 'Disponibile')],
    save = jest.fn(async () => {});
  h.methods.sendMessage.mockRejectedValueOnce(new Error('timeout'));
  await deliverTvEvents(h.deps, {
    events,
    save,
  });
  expect(events[0]).toMatchObject({
    attempts: 1,
    delivered: false,
  });
  expect(save.mock.invocationCallOrder[0]).toBeLessThan(
    h.methods.sendMessage.mock.invocationCallOrder[0]
  );
  events[0].attempts = 5;
  events[0].retryAt = 0;
  await deliverTvEvents(h.deps, {
    events,
    save,
  });
  expect(events[0].failed).toBe(true);
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(1);
});
it('goes on with the other series after a provider failure and saves the cursor first', async () => {
  const h = tvHarness();
  for (const imdb of ['tt0001', 'tt0002']) {
    const ctx = createTvContext(7, {
      chat: 10,
      imdb,
      season: 3,
      mode: 'follow',
    });
    await confirmTvFollow(h.deps, ctx);
  }
  h.plex.find.mockClear().mockRejectedValueOnce(new Error('offline'));
  const logging = jest.spyOn(console, 'error').mockImplementation(() => {});
  const cursor = () =>
    [...h.states.get('series_request_batches')!.values()].find((s) => s.kind === 'cursor');
  const cursors: unknown[] = [];
  h.plex.find.mockImplementationOnce(async () => {
    cursors.push(cursor());
    return present([1]);
  });
  await recoverTvSeries(h.deps);
  expect(h.plex.find.mock.calls.map(([imdb]) => imdb)).toEqual(['tt0001', 'tt0002']);
  expect(cursors).toEqual([expect.objectContaining({ after: 'tt0002' })]);
  logging.mockRestore();
});
it('does no scheduled reconciliation when suspended or out of budget', async () => {
  const h = tvHarness();
  h.deps.tvFlowEnabled = false;
  await recoverTvSeries(h.deps);
  h.deps.tvFlowEnabled = true;
  await recoverTvSeries(h.deps, 0);
  expect(h.plex.find).not.toHaveBeenCalled();
});
it('records issues separately, merges compatible users and requires the current admin log to resolve', async () => {
  const h = tvHarness();
  const ctx = make(7);
  await confirmTvIssue(h.deps, ctx);
  await confirmTvIssue(h.deps, make(8));
  expect(h.records).toHaveLength(0);
  expect(h.states.get('content_issues')!.size).toBe(1);
  const issue = firstIssue(h);
  expect(issue.users).toHaveLength(2);
  const admin = {
    ...query(`ti:${issue.id}:resolved`),
    message: {
      message_id: issue.log!.message,
      date: 1,
      chat: {
        id: -100,
        type: 'supergroup' as const,
        title: 'Admin',
      },
    },
  };
  await handleTvIssueAdmin(
    {
      ...admin,
      message: {
        ...admin.message,
        message_id: 999,
      },
    },
    h.deps
  );
  expect(firstIssue(h).status).toBe('active');
  await handleTvIssueAdmin(admin, h.deps);
  expect(firstIssue(h).status).toBe('resolved');
  expect(firstIssue(h).events).toHaveLength(2);
  await confirmTvIssue(h.deps, {
    ...ctx,
    consumed: false,
  });
  expect(h.states.get('content_issues')!.size).toBe(1);
});
it('stores inert issue log references before exposing administrative buttons', async () => {
  const h = tvHarness();
  const ctx = createTvContext(7, {
    chat: 10,
    imdb: IMDB,
    season: 3,
    mode: 'issue',
  });
  ctx.issueReason = 'file';
  ctx.goals = [
    {
      season: 3,
      goal: newGoal({
        user: '7',
        chat: 10,
        episodes: [7],
        language: 'any',
        generic: false,
        source: 'manual',
        observedAt: new Date().toISOString(),
      }),
    },
  ];
  await confirmTvIssue(h.deps, ctx);
  const send = h.methods.sendMessage.mock.calls.find((call) => call[0] === '-100')!;
  expect(send[2]).not.toHaveProperty('reply_markup');
  expect(firstIssue(h).log).toBeDefined();
  const logSave = jest
    .mocked(h.store.putTvState!)
    .mock.calls.findIndex(
      ([table, state]) => table === 'content_issues' && state.kind === 'issue' && !!state.log
    );
  expect(jest.mocked(h.store.putTvState!).mock.invocationCallOrder[logSave]).toBeLessThan(
    h.methods.editMessageText.mock.invocationCallOrder[0]
  );
});
it('honors revoked follow events after reconstruction without changing finite requests', async () => {
  const h = tvHarness();
  await confirmTvFollow(
    h.deps,
    createTvContext(7, {
      chat: 10,
      imdb: IMDB,
      season: 3,
      mode: 'follow',
    })
  );
  const follow = firstFollow(h);
  follow.events.push(notification(10, 'pending'));
  await saveTvState(h.deps, 'series_follows', follow);
  await h.click(`tu:${follow.id}`);
  expect(firstFollow(h).events[0].failed).toBe(true);
  expect(h.store.updateRequest).not.toHaveBeenCalled();
});
const make = (user: number) => {
  const ctx = createTvContext(user, {
    chat: 10,
    imdb: IMDB,
    season: 3,
    mode: 'issue',
  });
  ctx.issueReason = 'audio';
  ctx.note = 'Italiano assente';
  ctx.goals = [
    {
      season: 3,
      goal: newGoal({
        user: String(user),
        chat: 10,
        episodes: [7],
        language: 'any',
        generic: false,
        source: 'manual',
        observedAt: new Date().toISOString(),
      }),
    },
  ];
  return ctx;
};
