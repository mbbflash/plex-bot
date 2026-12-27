import { BotDatabase } from '../src/infrastructure/bot-database';
import { localDatabase } from '../src/infrastructure/local-database';
import { fillMissingTitles, hasMissingTitles } from '../src/infrastructure/missing-titles';

const row = (request_id: string, imdb: string, extra = {}) => ({
  request_id,
  id: `imdb.com/title/${imdb}`,
  madeby: 'anna',
  users: '7',
  timestamp: '2026-05-03T10:00:00.000Z',
  status: 'completata',
  ...extra,
});
const known = jest.fn(async ({ imdb }: { imdb?: string }) => ({
  ref: { type: 'movie' as const, imdb: imdb! },
  title: `Titolo ${imdb}`,
}));
const setup = async (rows: object[]) => {
  const database = new BotDatabase(localDatabase());
  await database.table('requests').addRows(rows);
  return database;
};
const saved = async (database: BotDatabase) =>
  (await database.read('requests')).map(({ data }) => data);
beforeEach(() => known.mockClear());

it('fills only the title of the requests without one, asking once for each film', async () => {
  const rows = [
    row('a', 'tt1'),
    row('b', 'tt1', { status: 'declinata' }),
    row('c', 'tt2', { status: '', season: 2, title: ' ' }),
    row('d', 'tt3', { title: 'Dune' }),
  ];
  const database = await setup(rows);
  const before = await saved(database);
  expect(await fillMissingTitles(database, { details: known })).toBe(false);
  expect(await saved(database)).toEqual(
    before.map((item, index) => ({
      ...item,
      title: ['Titolo tt1', 'Titolo tt1', 'Titolo tt2', 'Dune'][index],
    }))
  );
  expect(known).toHaveBeenCalledTimes(2);
  expect(await hasMissingTitles(database)).toBe(false);
});

it('goes on in another execution after 40 calls', async () => {
  const database = await setup(
    Array.from({ length: 53 }, (_, index) => row(`r${index}`, `tt${index + 1}`))
  );
  expect(await fillMissingTitles(database, { details: known })).toBe(true);
  expect(known).toHaveBeenCalledTimes(40);
  expect(await fillMissingTitles(database, { details: known })).toBe(false);
  expect(known).toHaveBeenCalledTimes(53);
});

it('changes nothing and waits for the next round when IMDb does not answer', async () => {
  const database = await setup([row('a', 'tt1')]);
  database.takeChanged();
  expect(await fillMissingTitles(database, { details: async () => undefined })).toBe(false);
  expect(database.hasChanges()).toBe(false);
  expect(await hasMissingTitles(database)).toBe(true);
});
