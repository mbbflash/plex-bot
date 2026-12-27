import { saveInventory, loadInventory } from '../src/infrastructure/plex-inventory';
import { BotDatabase } from '../src/infrastructure/bot-database';
import { localDatabase } from '../src/infrastructure/local-database';
import { TmdbRadar } from '../src/infrastructure/tmdb-radar';
import { wantedSeries } from '../src/infrastructure/wanted-series';
import { next, setup, show, SATURDAY } from './support/radar-setup';

const request = (request_id: string, values: object) => ({
  request_id,
  users: '5',
  status: '',
  ...values,
});

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

it('says once that TMDB is off and starts again when it is back', async () => {
  const { state, steps, texts, command, data } = setup();
  state.enabled = false;
  await steps();
  await steps();
  expect(texts()).toEqual([expect.stringMatching(/^TMDB è spento, quindi non preparo più/)]);
  await command('/tendenze');
  expect(texts()[1]).toMatch(/^TMDB è spento, quindi non posso/);
  expect(data.paths).toEqual([]);
  state.enabled = true;
  await steps();
  expect(texts()[2]).toContain('📅 Serie in uscita');
  state.enabled = false;
  state.now += 7 * 86_400_000;
  await steps();
  expect(texts()).toHaveLength(4);
});

it('stops half way when TMDB is turned off', async () => {
  const { state, create, own, data, texts } = setup();
  own(1);
  data.shows = [show(1, next(1, 2, '2026-12-28'))];
  expect(await create().run()).toBe(0);
  state.enabled = false;
  expect(await create().run()).toBeUndefined();
  expect(create().store.run).toBeUndefined();
  expect(texts()).toHaveLength(1);
});

it('goes on from the last good step after an error', async () => {
  const { data, own, create, steps, texts } = setup();
  own(1);
  data.shows = [show(1, next(1, 2, '2026-12-28'))];
  await create().run();
  data.down = true;
  expect(await create().run()).toBe(60_000);
  expect(await create().run()).toBe(60_000);
  // Dopo tre errori di fila aspetta il giro dei 30 minuti.
  expect(await create().run()).toBeUndefined();
  expect(create().due()).toBe(true);
  data.down = false;
  await steps();
  expect(texts()).toHaveLength(1);
  expect(data.paths.filter((path) => path.startsWith('find/'))).toHaveLength(1);
});

it('gives up with a message, sooner when someone is waiting', async () => {
  const { data, state, command, create, texts } = setup();
  data.down = true;
  for (let index = 0; index < 12; index += 1) {
    await create().run();
  }
  expect(texts()).toEqual([expect.stringMatching(/^Non sono riuscito a preparare le uscite/)]);
  expect(create().due()).toBe(false);
  state.now = SATURDAY;
  state.library = undefined;
  data.down = false;
  await command('/uscite');
  for (let index = 0; index < 3; index += 1) {
    await create().run();
  }
  expect(texts().at(-1)).toMatch(/^Non sono riuscito/);
  expect(data.paths.some((path) => path.startsWith('discover/'))).toBe(false);
});

it('repeats only the last step when Telegram does not answer', async () => {
  const { api, steps, texts, data, create } = setup();
  data.shows = [show(1, next(1, 2, '2026-12-28'))];
  data.released = [1];
  api.sendMessage.mockRejectedValueOnce(new Error('offline'));
  await steps();
  expect(texts()).toHaveLength(2);
  expect(texts()[1]).toBe(texts()[0]);
  expect(create().store.done('week')).toBe('2026-12-27');
});

it('answers only in the admin channel and only when it is the bot named', async () => {
  const { command, texts, create } = setup();
  expect(await command('/uscite', { chat: '-1002' })).toBe(true);
  expect(await command('/uscite@altro_bot')).toBe(true);
  expect(await command('/uscite domani')).toBe(false);
  expect(texts()).toEqual([]);
  expect(create().store.asked('week')).toBe(false);
  await command('/Tendenze@questo_bot', { off: true });
  expect(create().store.asked('month')).toBe(false);
});

it('reads only what it understands from TMDB', async () => {
  const answers: unknown[] = [
    { name: 'A\n\u{1F600}'.padEnd(200, 'x'), seasons: 'no', external_ids: { imdb_id: 'tt1/../x' } },
    { name: 7 },
    [],
  ];
  const fetcher = jest.fn(async () => Response.json(answers.shift()));
  const catalog = new TmdbRadar('segreto', fetcher as unknown as typeof fetch);
  const series = await catalog.series(1, '2026-12-28', true);
  expect(series).toMatchObject({ episodes: [], votes: 0, major: false });
  expect(series).not.toHaveProperty('imdb');
  expect(await catalog.series(2, '2026-12-28', true)).toBeUndefined();
  expect(await catalog.film(3)).toBeUndefined();
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).not.toContain('segreto');
  expect(init.redirect).toBe('error');
});

it('reads the wanted series without the people who asked', async () => {
  const database = new BotDatabase(localDatabase());
  await database
    .table('requests')
    .addRows([
      request('a', { id: 'imdb.com/title/tt1', content_type: 'series' }),
      request('b', { id: 'imdb.com/title/tt2', content_type: 'movie' }),
      request('c', { id: 'imdb.com/title/tt3', content_type: 'series', status: 'completata' }),
    ]);
  await database.table('series_follows').addRow({ id: 'x', payload: 'rotto' });
  expect(await wantedSeries(database)).toEqual(['tt1']);
});

it('uses the saved Plex library until it expires', () => {
  let saved = '';
  const storage = { load: () => saved, save: (value: string) => void (saved = value) };
  const item = { ratingKey: '1', libraryId: '1', libraryTitle: 'Serie' };
  saveInventory(
    storage,
    {
      expiresAt: 100,
      value: { movie: new Map(), series: new Map([['tt1', [item]]]) },
    },
    'casa'
  );
  expect(loadInventory(storage, 99, 'casa')?.value.series.has('tt1')).toBe(true);
  expect(loadInventory(storage, 101, 'casa')).toBeUndefined();
});
