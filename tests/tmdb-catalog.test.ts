import { TmdbCatalog } from '../src/infrastructure/tmdb-catalog';
import { IMDB } from './support/present-series';
const response = (data: unknown, ok = true) =>
  Response.json(data ?? null, { status: ok ? 200 : 503 });
const episodeData = (season = 3) => ({
  season_number: season,
  episodes: [
    { season_number: season, episode_number: 7, air_date: '2026-08-01' },
    { season_number: season, episode_number: 8, air_date: null },
  ],
});
const fetcher = () =>
  jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
    .mockResolvedValueOnce(response(episodeData()));
it('resolves exact IMDb identity, caches responses, keeps null dates uncertain and never proves conclusion', async () => {
  const fetch = fetcher(),
    catalog = new TmdbCatalog('private', fetch);
  const season = await catalog.season(IMDB, 3);
  expect(season).toMatchObject({
    imdbId: IMDB,
    season: 3,
    episodes: [{ episode: 7, airDate: '2026-08-01' }, { episode: 8 }],
  });
  expect(season?.concluded).toBeUndefined();
  await catalog.season(IMDB, 3);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0][0]).toContain(`find/${IMDB}?external_source=imdb_id`);
});
it.each([401, 429, 503])('falls back on HTTP %s without retries', async () => {
  const fetch = jest
    .fn<ReturnType<typeof globalThis.fetch>, Parameters<typeof globalThis.fetch>>()
    .mockResolvedValue(response({}, false));
  expect(await new TmdbCatalog('private', fetch).season(IMDB, 3)).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('does not contact the provider without credentials', async () => {
  const fetch = jest.fn<ReturnType<typeof globalThis.fetch>, Parameters<typeof globalThis.fetch>>();
  expect(await new TmdbCatalog(undefined, fetch).series(IMDB)).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});
it.each([
  { tv_results: [] },
  { tv_results: [{ id: 1 }, { id: 2 }] },
  { tv_results: [{ id: '123' }] },
])('rejects ambiguous identity %j', async (data) => {
  const fetch = jest
    .fn<ReturnType<typeof globalThis.fetch>, Parameters<typeof globalThis.fetch>>()
    .mockResolvedValue(response(data));
  expect(await new TmdbCatalog('private', fetch).season(IMDB, 3)).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it.each([
  episodeData(4),
  { season_number: 3, episodes: [{ episode_number: 7, season_number: 4 }] },
  {
    season_number: 3,
    episodes: [
      { episode_number: 7, season_number: 3 },
      { episode_number: 7, season_number: 3 },
    ],
  },
])('rejects incompatible season data %j', async (data) => {
  const fetch = jest
    .fn<ReturnType<typeof globalThis.fetch>, Parameters<typeof globalThis.fetch>>()
    .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
    .mockResolvedValueOnce(response(data));
  expect(await new TmdbCatalog('private', fetch).season(IMDB, 3)).toBeUndefined();
});
it('aggregates a bounded batch into one namespace-compatible append request', async () => {
  const fetch = jest
    .fn<ReturnType<typeof globalThis.fetch>, Parameters<typeof globalThis.fetch>>()
    .mockResolvedValueOnce(response({ tv_results: [{ id: 123 }] }))
    .mockResolvedValueOnce(response({ 'season/2': episodeData(2), 'season/3': episodeData(3) }));
  const catalog = new TmdbCatalog('private', fetch);
  expect(await catalog.seasons(IMDB, [2, 3])).toHaveLength(2);
  expect(fetch.mock.calls[1][0]).toContain('append_to_response=season/2,season/3');
  expect(
    await catalog.seasons(
      IMDB,
      Array.from({ length: 21 }, (_, i) => i)
    )
  ).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('falls back on provider rejection and retries only a subsequent interaction', async () => {
  const fetch = jest
    .fn<ReturnType<typeof globalThis.fetch>, Parameters<typeof globalThis.fetch>>()
    .mockRejectedValue(new Error('timeout'));
  const catalog = new TmdbCatalog('private', fetch);
  expect(await catalog.season(IMDB, 3)).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(1);
});
