import { SqlRequestStore } from '../src/infrastructure/sql-request-store';
import { compactNotificationEvents } from '../src/infrastructure/notification-archive';
import { requestNotificationEvents } from '../src/domain/request-notifications';
import { notification } from '../src/bot/tv-notifications';
import { memoryDatabase } from './support/memory-database';
import { putTvState, listTvState } from '../src/infrastructure/sql-tv-state';
import type { SeriesFollow } from '../src/domain/tv-state';

const completed = () => ({ ...notification(7, 'notification '.repeat(9)), delivered: true });

it('archives terminal history in full before shrinking oversized incoming request queues', async () => {
  const history = Array.from({ length: 150 }, completed);
  const pending = Array.from({ length: 100 }, () => notification(7, 'new notification '.repeat(6)));
  const incoming = JSON.stringify([...history, ...pending]);
  expect(incoming.length).toBeGreaterThan(40_000);
  const h = memoryDatabase();
  await h.seed('requests', {
    request_id: 'one',
    id: 'tt1234567',
    users: '7',
    episode_events: JSON.stringify(history),
  });
  const store = new SqlRequestStore(h.database);
  await store.updateRequest({ request_id: 'one' }, { episode_events: incoming });
  expect(requestNotificationEvents(String(h.rows('requests')[0].episode_events))).toEqual(pending);
  expect(h.rows('notification_archive')).toHaveLength(150);
  expect(JSON.parse(String(h.rows('notification_archive')[0].payload))).toEqual(history[0]);
  // A delivery closure can still hold the old array after the first successful compaction.
  await store.updateRequest({ request_id: 'one' }, { episode_events: incoming });
  expect(requestNotificationEvents(String(h.rows('requests')[0].episode_events))).toEqual(pending);
  expect(h.rows('notification_archive')).toHaveLength(150);
});

it('retains terminal outcomes when the compacted row write fails, without duplicating the archive', async () => {
  const events = [completed()];
  const h = memoryDatabase();
  await h.seed('requests', {
    request_id: 'one',
    id: 'tt1234567',
    episode_events: JSON.stringify(events),
  });
  const store = new SqlRequestStore(h.database);
  h.faults.save = true;
  await expect(
    store.updateRequest({ request_id: 'one' }, { episode_events: JSON.stringify(events) })
  ).rejects.toThrow('save failed');
  expect(requestNotificationEvents(String(h.rows('requests')[0].episode_events))[0].delivered).toBe(
    true
  );
  await store.updateRequest({ request_id: 'one' }, { episode_events: JSON.stringify(events) });
  expect(h.rows('notification_archive')).toHaveLength(1);
  expect(h.rows('requests')[0].episode_events).toBe('[]');
});

it('never archives an outcome before it was saved and refuses identity collisions', async () => {
  const h = memoryDatabase();
  const event = completed();
  expect(await compactNotificationEvents(h.database, 'one', [event], [])).toEqual([event]);
  expect(h.rows('notification_archive')).toHaveLength(0);
  await compactNotificationEvents(h.database, 'one', [event], [event]);
  await expect(compactNotificationEvents(h.database, 'two', [event], [event])).rejects.toThrow(
    'identity'
  );
});

it('compacts follow payloads without changing their baseline or pending events', async () => {
  const h = memoryDatabase();
  const follow: SeriesFollow = {
    id: 'follow-one',
    kind: 'follow',
    imdb: 'tt1234567',
    season: 3,
    user: '7',
    chat: 10,
    active: true,
    seen: [1, 2],
    nextCheck: 0,
    events: [completed()],
  };
  await putTvState(h.database, 'series_follows', follow);
  const next = notification(10, 'new episode');
  await putTvState(h.database, 'series_follows', { ...follow, events: [...follow.events, next] });
  expect(await listTvState(h.database, 'series_follows')).toEqual([{ ...follow, events: [next] }]);
  expect(h.rows('notification_archive')).toHaveLength(1);
});
jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));
