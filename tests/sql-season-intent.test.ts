import { SqlRequestStore } from '../src/infrastructure/sql-request-store';
import {
  acceptedSeasonIntents,
  mergeSeasonIntent,
  seasonAction,
  seasonContext,
  seasonIntent,
} from '../src/domain/season-intent';
import { memoryDatabase } from './support/memory-database';
import { IMDB, library, range } from './support/present-series';

const selected = (episodes: number[]) =>
  seasonIntent(IMDB, 1, { status: 'present', entries: [library('a', { 1: episodes })] });

const fixture = async () => {
  const { database, seed, rows } = memoryDatabase();
  await seed('requests', {
    id: IMDB,
    season: 1,
    request_id: 'instance',
    timestamp: '2026-10-01',
    users: '7',
    madeby: 'alice',
    status: '',
    season_intents: mergeSeasonIntent(undefined, selected([1, 3]), '7'),
  });
  return { database, store: new SqlRequestStore(database), data: () => rows('requests')[0] };
};

it('reads a persisted batch in another store instance, and fails closed on inconsistent tokens', async () => {
  const f = await fixture();
  const contexts = [seasonContext(10, selected([1, 3])), seasonContext(10, selected(range(1, 8)))];
  await f.store.saveSeasonContexts(contexts);
  expect(await new SqlRequestStore(f.database).getSeasonContext(contexts[0].token)).toEqual(
    contexts[0]
  );
  expect(await f.store.getSeasonContext('missing')).toBeUndefined();
  const [row] = await f.database.table('season_contexts').getRows();
  row.assign({ chat_id: '999' });
  await row.save();
  await expect(f.store.getSeasonContext(contexts[0].token)).rejects.toThrow('Inconsistent');
});

it('merges two concurrently queued widenings with users, action history and delivery in each row save', async () => {
  const f = await fixture();
  const contexts = [
    seasonContext(10, selected(range(1, 8))),
    seasonContext(10, selected([1, 2, 4])),
  ].map((context) => ({ ...context, requestId: 'instance' }));
  await Promise.all(
    contexts.map((context, index) =>
      f.store.addUser({ request_id: 'instance' }, 8 + index, `click-${index}`, {
        context,
        coverage: `snapshot-${index}`,
        observedAt: '2026-10-04',
      })
    )
  );
  expect(acceptedSeasonIntents(f.data().season_intents).map((need) => need.users)).toEqual([
    ['7'],
    ['8'],
    ['9'],
  ]);
  expect(f.data().users).toBe('7&8&9');
  expect(f.data()).toMatchObject({
    action_ids: expect.stringContaining(seasonAction(contexts[0].token)),
    delivery_status: 'pending',
    log_coverage: 'snapshot-1',
  });
});

it('rejects widening without exact consent and blocks a closure that wins the race', async () => {
  const f = await fixture();
  const context = seasonContext(10, selected(range(1, 8)));
  const join = { context, coverage: 'current', observedAt: '2026-10-04' };
  await expect(f.store.addUser({ request_id: 'instance' }, 8, 'click', join)).rejects.toThrow(
    'consent'
  );
  context.requestId = 'different';
  await expect(f.store.addUser({ request_id: 'instance' }, 8, 'click', join)).rejects.toThrow(
    'consent'
  );
  context.requestId = 'instance';
  await f.store.updateRequest({ request_id: 'instance' }, { status: 'completata' });
  await expect(f.store.addUser({ request_id: 'instance' }, 8, 'click', join)).rejects.toThrow(
    'closed'
  );
  expect(f.data().users).toBe('7');
});

it('keeps accepted needs and token history on an idempotent repeated join', async () => {
  const f = await fixture();
  const context = seasonContext(10, selected([1, 3]));
  const join = { context, coverage: 'current', observedAt: '2026-10-04' };
  await f.store.addUser({ request_id: 'instance' }, 8, 'click', join);
  await f.store.addUser({ request_id: 'instance' }, 8, 'click', join);
  expect(acceptedSeasonIntents(f.data().season_intents)).toHaveLength(1);
  expect(f.data().users).toBe('7&8');
  expect(await f.store.getRow({ action_id: seasonAction(context.token) })).toMatchObject({
    request_id: 'instance',
  });
});
