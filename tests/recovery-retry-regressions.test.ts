import { randomUUID } from 'node:crypto';
import { recoverTvSeries } from './support/recover-series';
import { recoverOneIssue } from '../src/bot/tv-issue-recovery';
import { deliverTvIssue } from '../src/bot/tv-issues';
import { goalsCell, newGoal } from '../src/domain/episode-goals';
import type { ContentIssue } from '../src/domain/tv-state';
import { notification } from '../src/bot/tv-notifications';
import { tvHarness } from './support/tv-flow';
import { IMDB, library } from './support/present-series';

afterEach(() => jest.restoreAllMocks());

it('attempts a newly closed panel once per tick and respects its retry deadline', async () => {
  const h = tvHarness();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
  const row = {
    request_id: randomUUID(),
    id: IMDB,
    season: 3,
    users: '7',
    madeby: 'alice',
    timestamp: new Date().toISOString(),
    status: '' as const,
    chat_id: '-100',
    msg_id: '1',
    delivery_status: 'delivered' as const,
    episode_goals: goalsCell([
      newGoal({
        user: '7',
        chat: 10,
        episodes: [7],
        generic: false,
        language: 'any',
        source: 'manual',
        observedAt: new Date().toISOString(),
      }),
    ]),
  };
  await h.store.saveRequest(row);
  h.plex.find.mockResolvedValue({ status: 'present', entries: [library('tv', { 3: [7] })] });
  h.methods.editMessageText.mockRejectedValue(new Error('offline'));
  await recoverTvSeries(h.deps);
  expect(h.methods.editMessageText).toHaveBeenCalledTimes(1);
  expect(await h.store.getRow(row)).toMatchObject({ status: 'completata', delivery_attempts: 1 });
  await recoverTvSeries(h.deps);
  expect(h.methods.editMessageText).toHaveBeenCalledTimes(1);
  clock.mockReturnValue(1_800_000_060_000);
  await recoverTvSeries(h.deps);
  expect(h.methods.editMessageText).toHaveBeenCalledTimes(2);
});

const issue = (update: Partial<ContentIssue> = {}): ContentIssue => ({
  id: randomUUID(),
  kind: 'issue',
  imdb: IMDB,
  season: 3,
  episodes: [7],
  reason: 'audio',
  note: '',
  users: [{ user: '7', chat: 10 }],
  status: 'active',
  events: [],
  actions: [],
  retryAt: 0,
  ...update,
});

it('skips terminal issues without work and still delivers their pending notifications', async () => {
  const h = tvHarness();
  const terminal = issue({ status: 'resolved' });
  const active = issue();
  await h.store.putTvState!('content_issues', terminal);
  await h.store.putTvState!('content_issues', active);
  await recoverOneIssue(h.deps, Date.now() + 10_000);
  expect(h.methods.sendMessage).toHaveBeenCalledWith(
    '-100',
    expect.stringContaining('📨 Da sistemare'),
    expect.anything()
  );
  terminal.events.push(notification(10, 'Problema risolto'));
  await h.store.putTvState!('content_issues', terminal);
  h.methods.sendMessage.mockClear();
  await recoverOneIssue(h.deps, Date.now() + 10_000);
  expect(h.methods.sendMessage).toHaveBeenCalledWith(10, 'Problema risolto', expect.anything());
});

it('selects older pending work before a failing issue that was just attempted', async () => {
  const h = tvHarness();
  const first = issue({ id: 'a' });
  const second = issue({ id: 'b' });
  await h.store.putTvState!('content_issues', first);
  await h.store.putTvState!('content_issues', second);
  h.methods.sendMessage.mockRejectedValueOnce(new Error('offline'));
  await recoverOneIssue(h.deps, Date.now() + 10_000);
  await recoverOneIssue(h.deps, Date.now() + 10_000);
  expect(h.methods.sendMessage.mock.calls[1][1]).toContain(second.id);
});

it.each([
  new Error('Bad Request: message is not modified'),
  { description: 'Bad Request: MESSAGE IS NOT MODIFIED' },
])('accepts identical issue panels across supported Telegram error shapes', async (error) => {
  const h = tvHarness();
  const current = issue({ log: { chat: -100, message: 1 } });
  h.methods.editMessageText.mockRejectedValueOnce(error);
  await deliverTvIssue(h.deps, current);
  expect(current.deliveryAttempts).toBe(0);
  expect(current.retryAt).toBe(Number.MAX_SAFE_INTEGER);
});
