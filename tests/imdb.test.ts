import { ImdbAdapter } from '../src/infrastructure/imdb';
import type { ImdbSearch } from '../src/infrastructure/imdb-suggestions';

const hangingClient: ImdbSearch = (_name, _type, signal) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });

const result = (
  id: string,
  meta: { name: string; year?: number; type: string }
): jest.MockedFunction<ImdbSearch> =>
  jest.fn<ReturnType<ImdbSearch>, Parameters<ImdbSearch>>(async () => ({ id, ...meta }));

it('searches once and caches normalized movie metadata by IMDb ID', async () => {
  const client = result('tt0499549', { name: 'Avatar', year: 2009, type: 'feature' });
  const adapter = new ImdbAdapter(client, 100, () => new Date('2026-07-19T12:00:00.000Z'));

  await expect(adapter.search('Avatar', 'movie')).resolves.toBe('tt0499549');
  await expect(adapter.find('tt0499549', 'movie')).resolves.toEqual({
    status: 'available',
    title: 'Avatar',
    year: 2009,
    contentType: 'movie',
    acquiredAt: '2026-07-19T12:00:00.000Z',
  });
  expect(client).toHaveBeenCalledTimes(1);
  expect(client).toHaveBeenCalledWith('Avatar', 'movie', expect.any(AbortSignal));
});

it('looks up series metadata directly by IMDb ID and accepts an English title', async () => {
  const client = result('tt5753856', {
    name: 'Dark',
    year: 2017,
    type: 'TV series',
  });
  const adapter = new ImdbAdapter(client);

  await expect(adapter.find('imdb.com/title/tt5753856', 'series')).resolves.toEqual(
    expect.objectContaining({
      status: 'available',
      title: 'Dark',
      year: 2017,
      contentType: 'series',
    })
  );
  expect(client).toHaveBeenCalledWith('tt5753856', 'series', expect.any(AbortSignal));
});

it('rejects incompatible types and invalid years without blocking the lookup', async () => {
  const incompatible = new ImdbAdapter(
    result('tt0133093', { name: 'The Matrix', year: 1999, type: 'TV series' })
  );
  const noYear = new ImdbAdapter(result('tt0133093', { name: 'The Matrix', type: 'feature' }));

  await expect(incompatible.find('tt0133093', 'movie')).resolves.toEqual({
    status: 'unavailable',
  });
  await expect(noYear.find('tt0133093', 'movie')).resolves.toEqual(
    expect.not.objectContaining({ year: expect.anything() })
  );
});

it('converts provider errors, malformed IDs and timeouts into unavailable results', async () => {
  const errorClient = jest.fn().mockRejectedValue(new Error('offline'));

  await expect(new ImdbAdapter(errorClient).find('tt0133093', 'movie')).resolves.toEqual({
    status: 'unavailable',
  });
  await expect(new ImdbAdapter(hangingClient, 1).find('tt0133093', 'movie')).resolves.toEqual({
    status: 'unavailable',
  });
  await expect(new ImdbAdapter(errorClient).find('not-an-id', 'movie')).resolves.toEqual({
    status: 'unavailable',
  });
});

it('reads cached metadata without calling IMDb', async () => {
  const client = result('tt0499549', { name: 'Avatar', year: 2009, type: 'feature' });
  const adapter = new ImdbAdapter(client);

  expect(adapter.cached('tt0499549', 'movie')).toBeUndefined();
  await adapter.search('Avatar', 'movie');

  expect(adapter.cached('tt0499549', 'movie')).toMatchObject({ title: 'Avatar' });
  expect(adapter.cached('tt0499549', 'series')).toBeUndefined();
  expect(adapter.cached('tt9999999', 'movie')).toBeUndefined();
  expect(client).toHaveBeenCalledTimes(1);
});
