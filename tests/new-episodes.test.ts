import type { Message } from 'grammy/types';
import { handleOpenListCommand } from '../src/bot/handlers/open-list-handler';
import { season, setup, tmdbShow } from './support/new-episodes-setup';
import { ADMIN } from './support/radar-setup';

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

it('goes from the button in /aperte to the list of what is missing', async () => {
  const { add, api, data, deps, episodes, items, press, shown, buttons, steps } = setup();
  add(1, [3, 10]);
  add(2, [0, 10, 4]);
  add(3, [0, 12]);
  add(4, [0, 1], []);
  add(5, [0, 10], [{ id: 'imdb://tt5' }]);
  add(6, [0, 1]);
  delete episodes.k6;
  // Tutta su Plex in due stagioni, che per TMDB sono una sola.
  add(7, [2, 6, 4]);
  add(8, [0, 10]);
  Object.assign(items[7], { title: 'Serie 1', year: 2023 });
  items[0].year = 1999;
  // La stessa serie in una seconda libreria, con un episodio in più.
  items.push({ ratingKey: 'copia', title: 'Serie 2', Guid: [{ id: 'imdb://tt2' }] });
  episodes.k2 = [...season(1, 10), ...season(2, 2), ...season(0, 9)];
  episodes.copia = season(2, 3);
  data.shows = [
    tmdbShow(1, [10, 8], [2, 8]),
    tmdbShow(2, [10, 8], [2, 5]),
    tmdbShow(3, [10, 8], [2, 8]),
    tmdbShow(5, [10], [1, 10]),
    tmdbShow(6, [10], [1, 10]),
    tmdbShow(7, [10], [1, 10]),
    tmdbShow(8, [10, 1], [2, 1]),
  ];
  await handleOpenListCommand(
    {
      text: '/aperte',
      chat: { id: Number(ADMIN), type: 'channel' },
      sender_chat: { id: Number(ADMIN) },
    } as unknown as Message,
    deps
  );
  expect(JSON.stringify(api.sendMessage.mock.calls[0])).toContain('"ne:new"');
  expect(await press('new', { message: 7 })).toBeUndefined();
  expect(await press('new', { message: 7 })).toMatch(/^Sto già controllando/);
  expect(api.sendMessage).toHaveBeenCalledTimes(2);
  await steps();
  expect(api.editMessageText.mock.calls.at(-1)?.[1]).toBe(50);
  expect(shown()).toBe(
    [
      '🔎 Episodi nuovi che non hai su Plex',
      '',
      '🆕 Stagioni nuove, 2',
      'Serie 1 (1999)',
      'stagione 2, 8 episodi · uscita il 22 dicembre',
      'Serie 1 (2023)',
      'stagione 2, 1 episodio · uscita il 22 dicembre',
      '',
      '▶️ Episodi nuovi, 1',
      'Serie 2',
      'stagione 2, episodi 4-5 · l’ultimo il 22 dicembre',
      '',
      '❓ Da guardare a mano, 1',
      'Serie 3',
      'su Plex gli episodi sono numerati in un altro modo',
      '',
      '⚠️ Non controllate, 2',
      'Serie 4',
      'su TMDB non trovo i suoi episodi',
      'Serie 6',
      'Plex non mostra i suoi episodi',
      '',
      'Date del paese d’origine; in italiano possono arrivare più tardi. Dati TMDB.',
    ].join('\n')
  );
  expect(buttons()).toEqual(['🔄 Rifai il controllo']);
});

it('works in small steps, shows how far it is and turns the pages', async () => {
  const { add, api, data, press, newEpisodes, shown, buttons, state, store, steps } = setup();
  for (let id = 1; id <= 32; id += 1) {
    add(id, [0, 10]);
    data.shows.push(tmdbShow(id, [10, 8], [2, 8]));
  }
  await press('go');
  expect(api.sendMessage).not.toHaveBeenCalled();
  await newEpisodes.run();
  state.now += 6_000;
  await newEpisodes.run();
  expect(data.paths).toHaveLength(10);
  expect(shown()).toContain('Controllate 10 serie su 32.');
  await steps();
  expect(shown()).toContain('pagina 1 di 3');
  expect(shown().length).toBeLessThan(4096);
  expect(buttons()).toEqual(['Pagina successiva ▶', '🔄 Rifai il controllo']);
  await press('2');
  expect(shown()).toContain('pagina 3 di 3');
  expect(await press('1', { message: 49 })).toMatch(/^Questo elenco è vecchio/);
  expect(newEpisodes.due()).toBe(false);
  state.now += 151 * 86_400_000;
  newEpisodes.due();
  expect(store.result).toBeUndefined();
});

const ended = (id: number, last: [number, number]) => {
  const show = tmdbShow(id, [10, 8], last, 'Ended');
  show.last_episode_to_air.air_date = '2021-12-10';
  return show;
};

it('keeps the series that ended long ago in a list of their own', async () => {
  const { add, data, press, shown, buttons, steps } = setup();
  for (let id = 1; id <= 16; id += 1) {
    add(id, [2, 10]);
    data.shows.push(ended(id, [2, 8]));
  }
  add(17, [0, 10, 6]);
  add(18, [0, 10, 8]);
  add(19, [0, 18]);
  add(20, [0, 12]);
  data.shows.push(...[17, 18, 19, 20].map((id) => ended(id, [2, 8])));
  await press('go');
  await steps();
  expect(shown()).toMatch(/^✅ Non manca niente/);
  expect(buttons()).toEqual(['📼 Serie finite incomplete, 18', '🔄 Rifai il controllo']);
  await press('f0');
  expect(shown()).toContain('📼 Serie finite, incomplete su Plex, pagina 1 di 2');
  expect(shown()).toContain(
    '📦 Stagioni che mancano, 16\nSerie 1\nstagione 2, 8 episodi · uscita il 10 dicembre 2021'
  );
  expect(buttons()).toEqual([
    'Pagina successiva ▶',
    '↩️ Torna agli episodi nuovi',
    '🔄 Rifai il controllo',
  ]);
  await press('f1');
  expect(shown()).toContain(
    '⏹️ Ultimi episodi che mancano, 1\nSerie 17\nstagione 2, episodi 7-8 · l’ultimo il 10 dicembre 2021'
  );
  expect(shown()).toContain('❓ Da guardare a mano, 1\nSerie 20');
  expect(shown()).not.toMatch(/Serie 1[89]/);
  await press('0');
  expect(shown()).toMatch(/^✅ Non manca niente/);
});

it('says when nothing is missing', async () => {
  const { add, data, press, shown, steps } = setup();
  add(1, [0, 10]);
  data.shows = [tmdbShow(1, [10], [1, 10])];
  await press('go');
  await steps();
  expect(shown()).toMatch(/^✅ Non manca niente\n\nLe serie/);
});

it('goes on after a short error and says who does not answer after three', async () => {
  const { add, data, press, newEpisodes, shown, buttons, plex, state, steps } = setup();
  add(1, [0, 10]);
  data.shows = [tmdbShow(1, [10], [1, 10])];
  await press('go');
  await newEpisodes.run();
  data.down = true;
  expect(await newEpisodes.run()).toBe(10_000);
  data.down = false;
  await steps();
  expect(shown()).toMatch(/^✅/);
  data.down = true;
  await press('go');
  await steps();
  expect(shown()).toMatch(/^⚠️ TMDB non risponde/);
  plex.down = true;
  await press('go');
  await steps();
  expect(shown()).toMatch(/^⚠️ Plex non risponde/);
  expect(buttons()).toEqual(['🔄 Riprova']);
  state.enabled = false;
  data.paths.length = 0;
  await press('go');
  await steps();
  expect(shown()).toMatch(/^⚠️ TMDB è spento/);
  expect(data.paths).toEqual([]);
  expect(newEpisodes.due()).toBe(false);
});

it('starts only for the administrators, in their channel', async () => {
  const { press, schedule, store } = setup();
  await press('go', { user: 2 });
  await press('go', { chat: '-1002' });
  expect(schedule).not.toHaveBeenCalled();
  expect(store.run).toBeUndefined();
});

it('gives up on a step that Cloudflare keeps interrupting, after trying a smaller one', async () => {
  const { add, data, press, newEpisodes, shown, store } = setup();
  for (let id = 1; id <= 12; id += 1) {
    add(id, [0, 10]);
    data.shows.push(tmdbShow(id, [10], [1, 10]));
  }
  await press('go');
  await newEpisodes.run();
  store.run = { ...store.run!, failures: 1 };
  await newEpisodes.run();
  expect(store.run?.shows).toHaveLength(9);
  store.run = { ...store.run!, failures: 3 };
  await newEpisodes.run();
  expect(shown()).toMatch(/^⚠️ Il controllo si è interrotto/);
  expect(store.run).toBeUndefined();
});
