import type { CallbackQuery, Message } from 'grammy/types';
import { handleOpenListCommand } from '../src/bot/handlers/open-list-handler';
import { handleSagasCallback } from '../src/bot/handlers/sagas-handler';
import { Sagas } from '../src/bot/sagas';
import type { HandlerDependencies } from '../src/bot/types';
import { localDatabase } from '../src/infrastructure/local-database';
import { SqlSagas } from '../src/infrastructure/sql-sagas';
import { WikidataSagas } from '../src/infrastructure/wikidata-sagas';
import { ADMIN } from './support/radar-setup';

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

type Row = Record<string, string>;
const wiki = (id: string) => `http://www.wikidata.org/entity/${id}`;
const title = (saga: string, id: number, date: string, values: Row = {}): Row => ({
  saga: wiki(saga),
  imdb: `tt${id}`,
  title: `Titolo ${id}`,
  date: `${date}T00:00:00Z`,
  series: '0',
  ...values,
});

/** Wikidata finto: appartenenze, titoli delle saghe, titoli collegati a uno solo, nomi. */
const setup = () => {
  const data = {
    status: 200,
    queries: [] as string[],
    own: [] as Row[],
    members: [] as Row[],
    linked: [] as Row[],
    names: {} as Row,
  };
  const answer = (query: string): Row[] => {
    if (query.includes('SELECT DISTINCT ?own')) {
      return data.own;
    }
    if (query.includes('SELECT DISTINCT ?saga')) {
      return Object.entries(data.names).map(([id, label]) => ({ saga: wiki(id), label }));
    }
    return query.includes('wdt:P155') ? data.linked : data.members;
  };
  const fetcher = jest.fn(async (_url: unknown, init: RequestInit) => {
    const query = String((init.body as URLSearchParams).get('query'));
    data.queries.push(query);
    const bindings = answer(query).map((row) =>
      Object.fromEntries(Object.entries(row).map(([name, value]) => [name, { value }]))
    );
    return new Response(JSON.stringify({ results: { bindings } }), { status: data.status });
  });
  const api = {
    sendMessage: jest.fn(async (..._args: unknown[]) => ({ message_id: 50 })),
    editMessageText: jest.fn(async (..._args: unknown[]) => ({})),
    answerCallbackQuery: jest.fn(async (..._args: unknown[]) => true),
    getChatMember: jest.fn(async (_chat: unknown, user: number) => ({
      status: user === 1 ? 'administrator' : 'member',
    })),
  };
  const state = { library: new Set(['tt1', 'tt2', 'non un codice']) as Set<string> | undefined };
  const store = new SqlSagas(localDatabase());
  const schedule = jest.fn(async () => {});
  const sagas = new Sagas(
    {
      store,
      schedule,
      source: new WikidataSagas(fetcher as unknown as typeof fetch),
      library: () => state.library,
      now: () => Date.parse('2026-12-28T12:00:00Z'),
    },
    api as never,
    ADMIN
  );
  const deps = { api, logChannel: ADMIN, sagas, store: {} } as unknown as HandlerDependencies;
  const press = async (action: string, { message = 50, user = 1, chat = ADMIN } = {}) => {
    const handled = await handleSagasCallback(
      {
        id: 'q',
        from: { id: user, is_bot: false },
        data: `sg:${action}`,
        message: { message_id: message, chat: { id: Number(chat), type: 'channel' } },
      } as unknown as CallbackQuery,
      deps
    );
    expect(handled).toBe(true);
    return (api.answerCallbackQuery.mock.calls.at(-1)?.[1] as { text?: string } | undefined)?.text;
  };
  const shown = () => String(api.editMessageText.mock.calls.at(-1)?.[2]);
  const buttons = () => {
    const options = api.editMessageText.mock.calls.at(-1)?.[3] as {
      reply_markup: { inline_keyboard: { text: string; callback_data: string }[][] };
    };
    return Object.fromEntries(
      options.reply_markup.inline_keyboard.flat().map((item) => [item.text, item.callback_data])
    );
  };
  return { api, buttons, data, deps, fetcher, press, sagas, schedule, shown, state, store };
};

const dexter = (test: ReturnType<typeof setup>) => {
  test.data.own = [
    { own: 'tt1', saga: wiki('Q10') },
    { own: 'tt2', saga: wiki('Q10') },
    { own: 'tt2', saga: wiki('Q11') },
    // Il catalogo di uno studio.
    { own: 'tt2', saga: wiki('Q26196748') },
  ];
  test.data.members = [
    title('Q10', 1, '2006-10-01', { series: '1' }),
    title('Q10', 3, '2025-07-11', { series: '3', title: 'Dexter: Resurrection' }),
    title('Q10', 4, '2024-12-13', { series: '1' }),
    title('Q10', 5, '2027-01-01'),
    title('Q10', 6, '2010-05-05'),
    title('Q10', 7, 'ignota'),
    title('Q10', 8, '2010-05-05', { imdb: 'tt8"} DROP' }),
    // Già compresa in Dexter.
    title('Q11', 4, '2024-12-13'),
    // Un elenco, che Wikidata non nomina.
    title('Q12', 9, '2020-01-01'),
  ];
  test.data.linked = [title('Q20', 30, '2026-02-02')];
  test.data.names = { Q10: 'Dexter (franchise)', Q11: 'Parte', Q20: 'Titolo\n2' };
};

it('goes from the button in /aperte to the sagas and to one of them', async () => {
  const test = setup();
  const { api, buttons, data, deps, press, sagas, shown } = test;
  dexter(test);
  await handleOpenListCommand(
    {
      text: '/aperte',
      chat: { id: Number(ADMIN), type: 'channel' },
      sender_chat: { id: Number(ADMIN) },
    } as unknown as Message,
    deps
  );
  expect(JSON.stringify(api.sendMessage.mock.calls[0])).toContain('"sg:new"');
  expect(await press('new', { message: 7 })).toBeUndefined();
  expect(await press('new', { message: 7 })).toMatch(/^Sto già controllando/);
  expect(await sagas.run()).toBeUndefined();
  expect(sagas.due()).toBe(false);
  expect(data.queries.join()).not.toContain('non un codice');
  expect(data.queries.join()).not.toContain('Q26196748');
  expect(shown()).toBe(
    [
      '🧩 Seguiti e spin-off che non hai su Plex',
      '',
      'Saghe, 2',
      '1. Titolo 2 · ne manca 1',
      '2. Dexter · ne mancano 3',
      '',
      'Tocca un numero per vedere i titoli.',
      '',
      'Controllo del 28 dicembre. Dati Wikidata.',
    ].join('\n')
  );
  expect(buttons()).toEqual({
    '1': 'sg:s:Q20:0',
    '2': 'sg:s:Q10:0',
    '🔄 Rifai il controllo': 'sg:go',
  });
  await press('s:Q20:0');
  expect(shown()).toContain('Su Plex ne hai 1, ne manca 1.');
  await press('s:Q10:0');
  expect(shown()).toBe(
    [
      '🧩 Dexter',
      '',
      '🎬 Film, 1',
      'Titolo 6 · 2010',
      '',
      '📺 Serie, 2',
      'Dexter: Resurrection · 2025',
      'Titolo 4 · 2024',
      '',
      'Su Plex ne hai 2, ne mancano 3. In italiano o in digitale possono arrivare più tardi. Dati Wikidata.',
    ].join('\n')
  );
  expect(JSON.stringify(api.editMessageText.mock.calls.at(-1))).toContain('/title/tt3');
});

it('hides a title or a whole saga, and brings them back', async () => {
  const test = setup();
  const { buttons, press, sagas, shown } = test;
  dexter(test);
  await press('go');
  await sagas.run();
  await press('h:Q10:0');
  expect(shown()).toContain('2. Dexter: Resurrection');
  await press(buttons()['2'].slice(3));
  expect(buttons()['🙈 2']).toBe('sg:z:Q10:0:tt3');
  await press('s:Q10:0');
  expect(shown()).not.toContain('Resurrection');
  await press('h:Q10:0');
  await press(buttons()['Tutta la saga'].slice(3));
  expect(buttons()['Fatto']).toBe('sg:l:0');
  // Resta nascosta anche dopo un altro controllo.
  await press('go');
  await sagas.run();
  expect(shown()).not.toContain('Dexter');
  await press(buttons()['🙈 Saghe nascoste, 1'].slice(3));
  expect(shown()).toContain('1. Dexter · ne mancano 3');
  await press(buttons()['1'].slice(3));
  await press(buttons()['🙈 Tutta la saga'].slice(3));
  await press(buttons()['🙈 2'].slice(3));
  await press(buttons()['Fatto'].slice(3));
  expect(shown()).toContain('Resurrection');
});

it('turns the pages, goes back to the right one and keeps the message short', async () => {
  const { buttons, data, press, sagas, shown, state } = setup();
  const ids = Array.from({ length: 25 }, (_, index) => index + 1);
  state.library = new Set(ids.map((id) => `tt${id}`));
  data.own = ids.map((id) => ({ own: `tt${id}`, saga: wiki(`Q${id}`) }));
  data.members = ids.flatMap((id) =>
    Array.from({ length: 40 }, (_, index) =>
      title(`Q${id}`, id * 1000 + index, `20${50 - id < 26 ? 50 - id : 10}-01-01`, {
        title: 'T'.repeat(200),
        series: String(index % 2),
      })
    )
  );
  data.names = Object.fromEntries(ids.map((id) => [`Q${id}`, 'N'.repeat(200)]));
  await press('go');
  await sagas.run();
  expect(shown()).toContain('pagina 1 di 3');
  await press('l:2');
  expect(Object.keys(buttons()).slice(0, 5)).toEqual(['21', '22', '23', '24', '25']);
  await press(buttons()['25'].slice(3));
  expect(shown()).toContain('pagina 1 di 3');
  expect(shown().length).toBeLessThan(4096);
  expect(buttons()['↩️ Torna alle saghe']).toBe('sg:l:2');
  await press('h:Q1:2');
  expect(buttons()['31']).toMatch(/^sg:y:Q1:2:tt/);
  expect(await press('l:0', { message: 49 })).toMatch(/^Questo elenco è vecchio/);
  expect(await press('y:Q1:0:tt1000', { message: 49 })).toMatch(/^Questo elenco è vecchio/);
  await press('s:Q999:0');
  expect(shown()).toContain('Saghe, 25');
});

it('says when nothing is missing', async () => {
  const { press, sagas, shown } = setup();
  await press('go');
  await sagas.run();
  expect(shown()).toContain('Non c’è niente.');
});

it('retries, then says who does not answer', async () => {
  const { buttons, data, fetcher, press, sagas, shown, state, store } = setup();
  data.status = 429;
  await press('go');
  expect(await sagas.run()).toBe(60_000);
  expect(await sagas.run()).toBe(60_000);
  expect(await sagas.run()).toBeUndefined();
  expect(shown()).toContain('Wikidata non risponde');
  expect(buttons()).toEqual({ '🔄 Riprova': 'sg:go' });
  // Interrotta tre volte da Cloudflare, senza passare dagli errori.
  store.run = { message: 50, failures: 3 };
  fetcher.mockClear();
  await sagas.run();
  expect(fetcher).not.toHaveBeenCalled();
  state.library = undefined;
  await press('go');
  await sagas.run();
  expect(shown()).toContain('Plex non risponde');
  expect(await sagas.run()).toBeUndefined();
});

it('obeys only the administrators, in their channel', async () => {
  const { deps, press, schedule, store } = setup();
  await press('new', { user: 2 });
  await press('y:Q10:0:tt3', { user: 2 });
  await press('new', { chat: '-1002' });
  expect(schedule).not.toHaveBeenCalled();
  expect(store.hidden().size).toBe(0);
  delete deps.sagas;
  expect(await press('new')).toMatch(/^Questo controllo non è attivo/);
});
