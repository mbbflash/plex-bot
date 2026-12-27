import { createTvContext } from '../src/bot/tv-common';
import type { SeriesFollow } from '../src/domain/tv-state';
import { listTvState, putTvState } from '../src/infrastructure/sql-tv-state';
import { memoryDatabase } from './support/memory-database';
import { IMDB } from './support/present-series';

const TABLE = 'series_request_batches';
const context = () => createTvContext(7, { chat: 10, imdb: IMDB, season: 3 });

it('replays TV upserts on the same row', async () => {
  const { database, rows } = memoryDatabase();
  const saved = context();
  await putTvState(database, TABLE, saved);
  await putTvState(database, TABLE, { ...saved, consumed: true });
  expect(rows(TABLE)).toHaveLength(1);
  expect(await listTvState(database, TABLE)).toEqual([{ ...saved, consumed: true }]);
});

it('rejects states of another table', async () => {
  const { database, rows } = memoryDatabase();
  await expect(putTvState(database, 'series_follows', context())).rejects.toThrow('wrong table');
  expect(rows('series_follows')).toHaveLength(0);
});

it('skips unreadable rows, keeps them and reports each one once without its content', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation();
  const { database, seed, rows } = memoryDatabase();
  const saved = context();
  await seed(
    TABLE,
    { id: 'different', payload: JSON.stringify(saved) },
    { id: 'broken', payload: '{"note":"privata"' }
  );
  // Anche una scelta nuova della stessa persona deve passare.
  await putTvState(database, TABLE, saved);
  expect(await listTvState(database, TABLE)).toEqual([saved]);
  expect(await listTvState(database, TABLE)).toEqual([saved]);
  expect(rows(TABLE)).toHaveLength(3);
  expect(log).toHaveBeenCalledTimes(2);
  expect(log.mock.calls.flat().map(String).join()).not.toContain('privata');
  log.mockRestore();
});

it('refuses oversized payloads without truncating', async () => {
  const { database, rows } = memoryDatabase();
  await expect(
    putTvState(database, TABLE, { ...context(), notice: 'x'.repeat(40_001) })
  ).rejects.toThrow();
  expect(rows(TABLE)).toHaveLength(0);
});

it('leaves no row behind when a series is no longer followed', async () => {
  const { database, rows } = memoryDatabase();
  const follow: SeriesFollow = {
    kind: 'follow',
    id: 'a'.repeat(32),
    user: '7',
    chat: 7,
    imdb: IMDB,
    season: 3,
    active: true,
    seen: [],
    baselineKnown: true,
    nextCheck: 0,
    events: [],
  };
  await putTvState(database, 'series_follows', follow);
  expect(rows('series_follows')).toHaveLength(1);
  await putTvState(database, 'series_follows', { ...follow, active: false });
  await putTvState(database, 'series_follows', { ...follow, active: false });
  expect(rows('series_follows')).toHaveLength(0);
});
