import { BotDatabase } from '../src/infrastructure/bot-database';
import { localDatabase } from '../src/infrastructure/local-database';
import { fillMissingTitles, hasMissingTitles } from '../src/infrastructure/missing-titles';
import { createTitleCatalog } from '../src/infrastructure/titles';

const row = (request_id: string, imdb: string, extra = {}) => ({
  request_id,
  id: `imdb.com/title/${imdb}`,
  madeby: 'anna',
  users: '7',
  timestamp: '2026-05-03T10:00:00.000Z',
  status: 'completata',
  ...extra,
});
const known = jest.fn(async (imdb: string) => [
  {
    ref: { type: imdb === 'tt4' ? ('series' as const) : ('movie' as const), imdb },
    title: `Titolo ${imdb}`,
  },
]);
const setup = async (rows: object[]) => {
  const database = new BotDatabase(localDatabase());
  await database.table('requests').addRows(rows);
  return database;
};
const saved = async (database: BotDatabase) =>
  (await database.read('requests')).map(({ data }) => data);
beforeEach(() => known.mockClear());

it('fills only the title and the type that are missing, asking once for each film', async () => {
  const rows = [
    row('a', 'tt1'),
    row('b', 'tt1', { status: 'declinata' }),
    row('c', 'tt2', { status: '', season: 2, title: ' ' }),
    row('d', 'tt3', { title: 'Dune', content_type: 'movie' }),
    row('e', 'tt4', { title: 'La serie' }),
  ];
  const database = await setup(rows);
  const before = await saved(database);
  expect(await fillMissingTitles(database, { search: known })).toBe(false);
  expect(await saved(database)).toEqual(
    before.map((item, index) => ({
      ...item,
      ...[
        { title: 'Titolo tt1', content_type: 'movie' },
        { title: 'Titolo tt1', content_type: 'movie' },
        { title: 'Titolo tt2' },
        {},
        { content_type: 'series' },
      ][index],
      ...(index !== 3 && { metadata_updated_at: expect.any(String) }),
    }))
  );
  expect(known).toHaveBeenCalledTimes(3);
  expect(await hasMissingTitles(database)).toBe(false);
});

it('goes on in another execution after 20 titles', async () => {
  const database = await setup(
    Array.from({ length: 53 }, (_, index) => row(`r${index}`, `tt${index + 1}`))
  );
  expect(await fillMissingTitles(database, { search: known })).toBe(true);
  expect(known).toHaveBeenCalledTimes(20);
  expect(await fillMissingTitles(database, { search: known })).toBe(true);
  expect(await fillMissingTitles(database, { search: known })).toBe(false);
  expect(known).toHaveBeenCalledTimes(53);
});

it('asks again after a month for a title that no catalog knows', async () => {
  const database = await setup([row('a', 'tt1')]);
  const [before] = await saved(database);
  const unknown = jest.fn(async () => []);
  expect(await fillMissingTitles(database, { search: unknown })).toBe(false);
  expect(await saved(database)).toEqual([{ ...before, metadata_updated_at: expect.any(String) }]);
  await fillMissingTitles(database, { search: unknown });
  expect(unknown).toHaveBeenCalledTimes(1);
  const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 24 * 60 * 60_000);
  await fillMissingTitles(database, { search: known });
  clock.mockRestore();
  expect(await saved(database)).toMatchObject([{ title: 'Titolo tt1', content_type: 'movie' }]);
});

it('changes nothing and waits for the next round when nobody answers', async () => {
  const database = await setup([row('a', 'tt1')]);
  database.takeChanged();
  expect(await fillMissingTitles(database, { search: async () => undefined })).toBe(false);
  expect(database.hasChanges()).toBe(false);
  expect(await hasMissingTitles(database)).toBe(true);
});

it.each([
  ['asks TMDB, films and series alike,', true, ['Serie', 'Film']],
  ['keeps the requests as they are while TMDB is off', false, [undefined, undefined]],
])('%s when IMDb refuses the calls', async (_what, enabled, titles) => {
  const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (!url.startsWith('https://api.themoviedb.org/')) {
      return new Response('', { status: 429 });
    }
    return Response.json(
      url.includes('/find/tt1?')
        ? { movie_results: [], tv_results: [{ id: 5, name: 'Serie' }] }
        : { movie_results: [{ id: 6, title: 'Film' }], tv_results: [] }
    );
  });
  const catalog = createTitleCatalog('key', { enabled: async () => enabled });
  const database = await setup([row('a', 'tt1'), row('b', 'tt2')]);
  expect(await fillMissingTitles(database, catalog)).toBe(false);
  expect((await saved(database)).map(({ title }) => title)).toEqual(titles);
  expect((await saved(database)).map(({ content_type }) => content_type)).toEqual(
    enabled ? ['series', 'movie'] : [undefined, undefined]
  );
  expect(fetcher).toHaveBeenCalledTimes(enabled ? 4 : 2);
  fetcher.mockRestore();
});
