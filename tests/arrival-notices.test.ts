import { followNotice, goalNotice, requestNotices } from '../src/bot/ask/notices';
import type { EpisodeGoal } from '../src/domain/episode-goals';
import type { RequestRecord } from '../src/domain/request';
import { validNotifications, type SeriesFollow } from '../src/domain/tv-state';

const request = (id = 'imdb.com/title/tt1234567') =>
  ({ id, title: 'The Bear', users: '7', season: 2 }) as RequestRecord;
const goal = (status: EpisodeGoal['status']) =>
  ({ user: '7', chat: 7, episodes: [1, 2], satisfied: [1], status }) as unknown as EpisodeGoal;

it('previews only the title that arrives', () => {
  const [arrived] = requestNotices(request(), 'success', true);
  expect(arrived.imdb).toBe('tt1234567');
  expect(arrived.text).toMatch(/scrivi\n\/dona\.$/);
  expect(validNotifications([arrived])).toBe(true);
  expect(goalNotice(request(), goal('satisfied'), false).imdb).toBe('tt1234567');
  expect(goalNotice(request(), goal('active'), false).imdb).toBe('tt1234567');
  const follow = { chat: 7, season: 2, imdb: 'tt1234567' } as SeriesFollow;
  expect(followNotice(follow, [3]).imdb).toBe('tt1234567');
  for (const action of ['stall', 'deny'] as const) {
    expect(requestNotices(request(), action, true)[0]).not.toHaveProperty('imdb');
  }
});

it('sends the text alone without an IMDb number', () => {
  const [event] = requestNotices(request('senza link'), 'success', false);
  expect(event).not.toHaveProperty('imdb');
  expect(validNotifications([{ ...event, imdb: 'https://altro.test' }])).toBe(false);
});
