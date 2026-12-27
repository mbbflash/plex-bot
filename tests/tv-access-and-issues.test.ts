import { deliverTvIssue } from '../src/bot/tv-issues';
import { recoverOneIssue } from '../src/bot/tv-issue-recovery';
import { reconcileTvFollow } from '../src/bot/tv-progress';
import { recoverTvSeries } from './support/recover-series';
import { saveTvState } from '../src/bot/tv-common';
import {
  firstFollow,
  firstIssue,
  follow as followSeason,
  report,
} from './support/follow-and-report';
import { tvHarness } from './support/tv-flow';
import { library, range } from './support/present-series';

const present = (episodes: number[]) => ({
  status: 'present' as const,
  entries: [library('tv', { 3: episodes })],
});

it('stops notices and follows for people without access', async () => {
  const h = tvHarness();
  const follow = await followSeason(h);
  h.deps.excluded = async (user) => user === '7';
  h.methods.sendMessage.mockClear();
  await reconcileTvFollow(h.deps, follow, present(range(1, 8)));
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
  expect(firstFollow(h).active).toBe(false);
  await saveTvState(h.deps, 'series_follows', { ...firstFollow(h), active: true, nextCheck: 0 });
  await recoverTvSeries(h.deps, Date.now() + 60_000);
  expect(firstFollow(h).active).toBe(false);
});

it('does not grow an issue when the same person confirms it again', async () => {
  const h = tvHarness();
  for (const user of [7, 7, 7, 8]) {
    await report(h, user);
  }
  expect(h.states.get('content_issues')!.size).toBe(1);
  expect(firstIssue(h).users.map(({ user }) => user)).toEqual(['7', '8']);
});

it('recovers the next issue when the first one cannot be saved', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const h = tvHarness();
  await report(h);
  const saved = firstIssue(h);
  const issue = (id: string, retryAt: number) => ({ ...saved, id, retryAt, log: undefined });
  h.states.get('content_issues')!.clear();
  await saveTvState(h.deps, 'content_issues', issue('broken', 1));
  await saveTvState(h.deps, 'content_issues', issue('healthy', 2));
  const put = h.deps.store.putTvState!;
  h.deps.store.putTvState = async (table, state) => {
    if (state.id === 'broken') {
      throw new Error('row too large');
    }
    await put(table, state);
  };
  await recoverOneIssue(h.deps, Date.now() + 60_000);
  expect(h.states.get('content_issues')!.get('healthy')).toHaveProperty('log');
});

it('checks the person and not the group before a notice', async () => {
  const h = tvHarness();
  await followSeason(h, { chat: -50 });
  h.deps.excluded = async (user) => user === '7';
  h.methods.sendMessage.mockClear();
  await reconcileTvFollow(h.deps, firstFollow(h), present(range(1, 8)));
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
});

it('keeps the card of an issue within one message and does not count a wait as a failure', async () => {
  const h = tvHarness();
  await report(h);
  const issue = firstIssue(h);
  const note = `${'x\n'.repeat(900)}ultima nota`;
  const waiting = { ...issue, note, log: undefined, deliveryAttempts: 0, retryAt: 0 };
  h.methods.sendMessage.mockRejectedValueOnce(
    Object.assign(new Error('Too Many Requests'), { error_code: 429 })
  );
  await deliverTvIssue(h.deps, waiting);
  expect(waiting.deliveryAttempts).toBe(0);
  const text = String(h.methods.sendMessage.mock.lastCall![1]);
  expect(text.length).toBeLessThan(4_096);
  expect(text).toContain('ultima nota');
});
