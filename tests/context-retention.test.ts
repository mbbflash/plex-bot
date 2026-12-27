import { BotDatabase } from '../src/infrastructure/bot-database';
import { SqlRequestStore } from '../src/infrastructure/sql-request-store';
import { createTvContext } from '../src/bot/tv-common';
import { IMDB } from './support/present-series';
import { localDatabase } from '../src/infrastructure/local-database';

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation();
  jest.spyOn(process.stdout, 'write').mockReturnValue(true);
});
afterEach(() => jest.restoreAllMocks());

const TABLE = 'series_request_batches';
const context = (user: number) =>
  createTvContext(user, { chat: user, imdb: IMDB, season: 1, mode: 'request' });

it('keeps only the latest choices of each person', async () => {
  const database = new BotDatabase(localDatabase());
  const store = new SqlRequestStore(database);
  const other = context(8);
  await store.putTvState!(TABLE, other);
  const own = Array.from({ length: 45 }, () => context(7));
  for (const item of own) {
    await store.putTvState!(TABLE, item);
  }
  const ids = (await database.read(TABLE)).map(({ id }) => id);
  expect(ids).toEqual([other.id, ...own.slice(5).map(({ id }) => id)]);
});

it('removes expired choices a few at a time and only those', async () => {
  const sql = localDatabase();
  const database = new BotDatabase(sql);
  const store = new SqlRequestStore(database);
  for (let user = 1; user <= 25; user++) {
    await store.putTvState!(TABLE, { ...context(user), expiresAt: 1 });
  }
  const live = context(99);
  await store.putTvState!(TABLE, live);
  database.takeChanged();
  expect(database.hasChanges()).toBe(false);
  await store.removeExpiredContexts!(Date.now());
  expect(database.hasChanges()).toBe(true);
  expect(await database.read(TABLE)).toHaveLength(6);
  await store.removeExpiredContexts!(Date.now());
  // Anche dopo un riavvio restano solo quelle ancora valide.
  expect((await new BotDatabase(sql).read(TABLE)).map(({ id }) => id)).toEqual([live.id]);
});

const row = (id: string, retryAt: number) => ({
  id,
  owner: 'one',
  payload: JSON.stringify({ id, retryAt, delivered: true }),
});

it('forgets the notices closed more than 90 days ago and keeps the unreadable ones', async () => {
  const database = new BotDatabase(localDatabase());
  const store = new SqlRequestStore(database);
  const now = Date.UTC(2026, 11, 27);
  const day = 24 * 60 * 60_000;
  await database
    .table('notification_archive')
    .addRows([
      row('recent', now - 89 * day),
      { id: 'broken', owner: 'one', payload: '{' },
      ...Array.from({ length: 25 }, (_, index) => row(`old-${index}`, now - 91 * day)),
    ]);
  const left = async () => (await database.read('notification_archive')).map(({ id }) => id);
  await store.removeExpiredContexts!(now);
  expect(await left()).toHaveLength(7);
  await store.removeExpiredContexts!(now);
  expect(await left()).toEqual(['recent', 'broken']);
});
