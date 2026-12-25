import { createTvContext } from '../src/bot/tv-common';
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

it('rejects inconsistent rows and states of another table', async () => {
  const { database, seed, rows } = memoryDatabase();
  const saved = context();
  await expect(putTvState(database, 'series_follows', saved)).rejects.toThrow('wrong table');
  await seed(TABLE, { id: 'different', payload: JSON.stringify(saved) });
  await expect(listTvState(database, TABLE)).rejects.toThrow('Inconsistent');
  expect(rows('series_follows')).toHaveLength(0);
});

it('refuses oversized payloads without truncating', async () => {
  const { database, rows } = memoryDatabase();
  await expect(
    putTvState(database, TABLE, { ...context(), notice: 'x'.repeat(40_001) })
  ).rejects.toThrow();
  expect(rows(TABLE)).toHaveLength(0);
});
