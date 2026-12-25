import type { RequestRecord } from '../src/domain/request';
import { SqlRequestStore } from '../src/infrastructure/sql-request-store';
import { memoryDatabase } from './support/memory-database';

const setup = async (...requests: Record<string, string>[]) => {
  const { database, seed, rows } = memoryDatabase();
  await seed('requests', ...requests);
  return { store: new SqlRequestStore(database), saved: () => rows('requests') };
};
const storeWith = async (...requests: Record<string, string>[]) => (await setup(...requests)).store;

describe('hasPendingRecovery', () => {
  it.each<Record<string, string>>([
    {},
    { delivery_status: 'pending', delivery_next_retry_at: '2099-01-01T00:00:00Z' },
    { delivery_status: 'sending', delivery_attempts: '5' },
  ])('keeps legacy or retryable backlog active: %j', async (row) => {
    const store = await storeWith({ id: 'a', status: 'attesa', ...row });
    expect(await store.hasPendingRecovery()).toBe(true);
  });

  it('excludes delivered, closed and exhausted rows from an empty backlog', async () => {
    const store = await storeWith(
      { id: 'a', delivery_status: 'delivered' },
      { id: 'b', delivery_status: 'failed' },
      { id: 'c', status: 'completata', delivery_status: 'pending' },
      { id: 'd', status: 'declinata' }
    );
    expect(await store.hasPendingRecovery()).toBe(false);
    expect(await (await storeWith()).hasPendingRecovery()).toBe(false);
  });
});

describe('getRowsByUser', () => {
  it('returns rows where the uid appears in the & separated users column', async () => {
    const store = await storeWith(
      { id: 'a', users: '111&222' },
      { id: 'b', users: '333' },
      { id: 'c', users: '222' }
    );
    const result = await store.getRowsByUser(222);
    expect(result.map((r) => r.id)).toEqual(['a', 'c']);
  });

  it('matches on exact ids, not substrings', async () => {
    const store = await storeWith({ id: 'a', users: '1122' }, { id: 'b', users: '22' });
    const result = await store.getRowsByUser(22);
    expect(result.map((r) => r.id)).toEqual(['b']);
  });

  it('reads enriched and legacy rows with optional metadata', async () => {
    const store = await storeWith(
      { id: 'a', madeby: 'alice', users: '22', timestamp: 'legacy' },
      {
        id: 'b',
        madeby: 'bob',
        users: '22',
        timestamp: '2026-07-18T12:00:00.000Z',
        title: 'Matrix',
        year: '1999',
        content_type: 'movie',
        metadata_updated_at: '2026-07-18T12:01:00.000Z',
      }
    );

    const [legacy, enriched] = await store.getRowsByUser(22);

    expect(legacy).toEqual(
      expect.objectContaining({ id: 'a', title: undefined, metadata_updated_at: undefined })
    );
    expect(enriched).toEqual(
      expect.objectContaining({
        title: 'Matrix',
        year: '1999',
        content_type: 'movie',
      })
    );
  });
});

it('selects one due open delivery, including legacy rows, and excludes failed or closed rows', async () => {
  const store = await storeWith(
    { id: 'failed', delivery_status: 'failed' },
    { id: 'closed', status: 'completata', delivery_status: 'pending' },
    { id: 'future', delivery_status: 'sending', delivery_next_retry_at: '2026-10-04T12:01:00Z' },
    { id: 'legacy' },
    { id: 'due', delivery_status: 'pending', delivery_attempts: '2' }
  );
  await expect(
    store.getRecoverableRequests(Date.parse('2026-10-04T12:00:00Z'))
  ).resolves.toMatchObject([{ id: 'legacy' }]);
});

describe('getRow', () => {
  it('returns the open row for an id and ignores closed rows', async () => {
    const store = await storeWith(
      { id: 'x', status: 'completata', users: '1' },
      { id: 'x', status: '', users: '2' }
    );
    const row = (await store.getRow({ id: 'x' })) as RequestRecord;
    expect(row.status).toBe('');
    expect(row.users).toBe('2');
  });

  it('distinguishes seasons and whole-content rows for the same id', async () => {
    const store = await storeWith(
      { id: 'x', season: '', status: '', users: '1' },
      { id: 'x', season: '3', status: '', users: '2' },
      { id: 'x', season: '4', status: '', users: '3' }
    );
    await expect(store.getRow({ id: 'x' })).resolves.toMatchObject({ users: '1' });
    await expect(store.getRow({ id: 'x', season: 3 })).resolves.toMatchObject({
      users: '2',
      season: 3,
    });
    await expect(store.getRow({ id: 'x', season: 4 })).resolves.toMatchObject({ users: '3' });
  });

  it('allows a new open season request when only closed history exists', async () => {
    const store = await storeWith(
      { id: 'x', season: '3', status: 'completata', users: '1' },
      { id: 'x', season: '4', status: '', users: '2' }
    );
    await expect(store.getRow({ id: 'x', season: 3 })).resolves.toBeUndefined();
  });

  it('returns undefined when only closed rows exist for an id', async () => {
    const store = await storeWith({ id: 'x', status: 'declinata', users: '1' });
    expect(await store.getRow({ id: 'x' })).toBeUndefined();
  });

  it('matches a localized presentation URL to a legacy storage key', async () => {
    const store = await storeWith({
      id: 'imdb.com/title/tt0133093',
      status: '',
      users: '1',
      timestamp: 'created',
    });

    await expect(store.getRow({ id: 'https://www.imdb.com/it/title/tt0133093/' })).resolves.toEqual(
      expect.objectContaining({ id: 'imdb.com/title/tt0133093' })
    );
  });
});

describe('addUser', () => {
  it('updates only the open row when closed history exists', async () => {
    const { store, saved } = await setup(
      { id: 'x', status: 'completata', users: '1' },
      { id: 'x', status: '', users: '2' }
    );
    await store.addUser({ id: 'x' }, 3);
    expect(saved().map(({ users }) => users)).toEqual(['1', '2&3']);
  });

  it('updates only the matching open season', async () => {
    const { store, saved } = await setup(
      { id: 'x', season: '3', status: '', users: '1' },
      { id: 'x', season: '4', status: '', users: '2' }
    );
    await store.addUser({ id: 'x', season: 4 }, 3);
    expect(saved().map(({ users }) => users)).toEqual(['1', '2&3']);
  });
});

describe('updateMetadata', () => {
  it('uses the immutable ID when timestamps collide and rejects ambiguous legacy rows', async () => {
    const { store, saved } = await setup(
      { id: 'x', timestamp: 'same', request_id: 'one', users: '7' },
      { id: 'x', timestamp: 'same', request_id: 'two', users: '8' }
    );
    await store.updateMetadata(
      { id: 'x', timestamp: 'same', request_id: 'two' },
      { title: 'Second' }
    );
    expect(saved().map(({ title }) => title)).toEqual([undefined, 'Second']);
    await expect(
      store.updateMetadata({ id: 'x', timestamp: 'same' }, { title: 'Ambiguous' })
    ).rejects.toThrow('Ambiguous');
  });

  it('targets one legacy row by canonical IMDb id and timestamp, changing nothing else', async () => {
    const closed = {
      request_id: 'closed',
      id: 'imdb.com/title/tt0133093',
      timestamp: 'old',
      status: 'completata',
      users: '1',
    };
    const open = {
      ...closed,
      request_id: 'open',
      timestamp: 'new',
      status: '',
      madeby: 'alice',
      title: 'Matrix',
    };
    const { store, saved } = await setup(closed, open);
    const update = { year: '1999', metadata_updated_at: '2026-07-18T12:00:00.000Z' };
    await store.updateMetadata(
      { id: 'https://www.imdb.com/it/title/tt0133093/', timestamp: 'new' },
      update
    );
    expect(saved()).toEqual([closed, { ...open, ...update }]);
  });
});

it('rejects duplicate legacy message references and preserves another reopened instance', async () => {
  const instance = { id: 'x', chat_id: '-100', status: '' };
  const { store, saved } = await setup(
    { ...instance, request_id: 'old', msg_id: '100' },
    { ...instance, request_id: 'new', msg_id: '200' }
  );
  await store.updateRequest({ request_id: 'old' }, { status: 'completata' });
  expect(saved().map(({ status }) => status)).toEqual(['completata', '']);
  await expect(store.getRow({ request_id: 'new' })).resolves.toMatchObject({ msg_id: '200' });
  await expect(store.updateRequest({ id: 'x' }, { status: 'declinata' })).rejects.toThrow('Stable');
  const repeated = await storeWith(
    { ...instance, request_id: 'one', msg_id: '100' },
    { ...instance, request_id: 'two', msg_id: '100' }
  );
  await expect(repeated.getRow({ chat_id: '-100', msg_id: '100' })).rejects.toThrow('Ambiguous');
});
