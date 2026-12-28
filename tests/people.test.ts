import type { CallbackQuery, Message } from 'grammy/types';
import { handlePeopleCallback, handlePeopleCommand } from '../src/bot/handlers/people-handler';
import type { HandlerDependencies } from '../src/bot/types';
import { WikidataPeople } from '../src/infrastructure/wikidata-people';
import { ADMIN } from './support/radar-setup';

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.useFakeTimers({ now: Date.parse('2026-12-28T12:00:00Z'), doNotFake: ['setTimeout'] });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

type Row = Record<string, string>;
const person = (id: number, name: string, values: Row = {}): Row => ({
  who: `http://www.wikidata.org/entity/Q${id}`,
  name,
  about: 'attore, regista e altro (1970-)',
  born: '1970-07-30T00:00:00Z',
  ...values,
});
const film = (id: number, date: string, values: Row = {}): Row => ({
  imdb: `tt${id}`,
  title: `Film ${id}`,
  date: `${date}T00:00:00Z`,
  directed: 'false',
  acted: 'true',
  documentary: '0',
  ...values,
});

const setup = () => {
  const data = { failures: 0, queries: [] as string[], people: [] as Row[], films: [] as Row[] };
  const fetcher = jest.fn(async (_url: unknown, init: RequestInit) => {
    const query = String((init.body as URLSearchParams).get('query'));
    data.queries.push(query);
    if (data.failures) {
      data.failures -= 1;
      return new Response('', { status: 429 });
    }
    const rows = query.includes('mwapi')
      ? data.people
      : query.includes('?directed')
        ? data.films
        : [{ label: 'Tom Hanks' }];
    const bindings = rows.map((row) =>
      Object.fromEntries(Object.entries(row).map(([name, value]) => [name, { value }]))
    );
    return new Response(JSON.stringify({ results: { bindings } }));
  });
  const api = {
    sendMessage: jest.fn(async (..._args: unknown[]) => ({ message_id: 50 })),
    editMessageText: jest.fn(async (..._args: unknown[]) => ({})),
    answerCallbackQuery: jest.fn(async (..._args: unknown[]) => true),
    getMe: jest.fn(async () => ({ username: 'questo_bot' })),
    getChatMember: jest.fn(async (_chat: unknown, user: number) => ({
      status: user === 1 ? 'administrator' : 'member',
    })),
  };
  const deps = {
    api,
    logChannel: ADMIN,
    people: new WikidataPeople(fetcher as unknown as typeof fetch, 0),
    films: () => new Map([['tt1', []]]),
  } as unknown as HandlerDependencies;
  const write = (text: string, chat = ADMIN) =>
    handlePeopleCommand(
      {
        text,
        chat: { id: Number(chat), type: 'channel' },
        sender_chat: { id: Number(chat) },
      } as unknown as Message,
      deps
    );
  const press = async (callback: string, { user = 1, chat = ADMIN } = {}) => {
    const handled = await handlePeopleCallback(
      {
        id: 'q',
        from: { id: user, is_bot: false },
        data: callback,
        message: { message_id: 50, chat: { id: Number(chat), type: 'channel' } },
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
  return { api, buttons, data, deps, press, shown, write };
};

it('chooses among the people with that name, then divides the films', async () => {
  const { api, buttons, data, press, shown, write } = setup();
  data.people = [
    // Trovato per il nome di nascita.
    person(1, 'Un altro'),
    person(2, 'Tom Hanks'),
    person(3, 'Colin Hanks', { about: '', born: '' }),
    person(4, ''),
    person(5, 'Senza codice', { who: 'Q5' }),
  ];
  data.films = [
    film(3, '1996-01-01', { directed: 'true' }),
    film(1, '1994-06-23'),
    film(2, '2025-05-18'),
    film(4, '2027-01-01'),
    film(5, 'ignota'),
    film(6, '2007-01-01', { documentary: '1' }),
    film(7, '2006-01-01', { documentary: '1', directed: 'true', acted: 'false' }),
    film(8, '2006-01-01', { imdb: 'tt8" DROP' }),
  ];
  expect(await write('/cerca hanks')).toBe(true);
  expect(shown()).toBe(
    [
      '🎭 Chi cerchi?',
      '',
      '1. Tom Hanks · attore, 1970',
      '2. Colin Hanks',
      '3. Un altro · attore, 1970',
      '',
      'Tocca il numero giusto. Se non c’è, scrivi nome e cognome.',
    ].join('\n')
  );
  expect(await press(buttons()['1'])).toBeUndefined();
  expect(shown()).toBe(
    [
      '🎭 Tom Hanks',
      '1 film su Plex, ne mancano 3.',
      '',
      '✅ Su Plex, 1',
      'Film 1 · 1994',
      '',
      '➖ Non su Plex, 3',
      'Film 2 · 2025',
      'Film 7 · 2006',
      'Film 3 · 1996, anche regia',
      '',
      'Dati Wikidata; qualche titolo può mancare.',
    ].join('\n')
  );
  expect(JSON.stringify(api.editMessageText.mock.calls.at(-1))).toContain('/title/tt2');
  const asked = data.queries.length;
  await press(buttons()['➖ Solo quelli che mancano']);
  expect(shown()).not.toContain('Film 1 ·');
  await press(buttons()['↩️ Tutti i film']);
  expect(shown()).toContain('Film 1 ·');
  expect(data.queries).toHaveLength(asked);
});

it('opens at once the only person with exactly that name, one page at a time', async () => {
  const { buttons, data, press, shown, write } = setup();
  data.people = [person(2, 'Tom Hanks'), person(3, 'Tom Hanks Junior')];
  data.films = Array.from({ length: 45 }, (_, index) =>
    film(index + 100, '2000-01-01', { title: 'T'.repeat(200) })
  );
  await write('/cerca@questo_bot  tom\nhanks');
  expect(shown()).toContain('🎭 Tom Hanks, pagina 1 di 3');
  expect(shown()).toContain('0 film su Plex, ne mancano 45.');
  expect(shown().length).toBeLessThan(4096);
  expect(Object.keys(buttons())).toEqual(['Pagina successiva ▶']);
  await press(buttons()['Pagina successiva ▶']);
  expect(shown()).toContain('pagina 2 di 3');
});

it('puts only the letters of the name in the search', async () => {
  const { data, shown, write } = setup();
  await write(`/cerca d'Amato" } DROP\\ haswbstatement:P31=Q1 ~*`);
  expect(data.queries[0]).toContain(
    `srsearch "d'Amato DROP haswbstatement P31 Q1 haswbstatement:P31=Q5`
  );
  expect(shown()).toContain("Non trovo «d'Amato");
  data.queries.length = 0;
  await write('/cerca ???');
  expect(data.queries).toHaveLength(0);
  expect(shown()).toContain('Non trovo «???»');
});

it('tries once more, then says who does not answer', async () => {
  const { api, data, deps, press, shown, write } = setup();
  data.people = [person(2, 'Tom Hanks')];
  data.failures = 1;
  await write('/cerca hanks');
  expect(shown()).toContain('Tom Hanks');
  data.failures = 2;
  await write('/cerca hanks');
  expect(shown()).toBe('⚠️ Wikidata non risponde. Riprova tra un minuto.');
  data.failures = 9;
  const edits = api.editMessageText.mock.calls.length;
  expect(await press('fp:Q9:a:0')).toBe('Wikidata non risponde. Riprova tra un minuto.');
  expect(api.editMessageText.mock.calls).toHaveLength(edits);
  const last = () => String(api.sendMessage.mock.calls.at(-1)?.[1]);
  deps.films = () => undefined;
  await write('/cerca hanks');
  expect(last()).toMatch(/^Plex non risponde/);
  expect(await press('fp:Q2:a:0')).toMatch(/^Plex non risponde/);
  await write('/cerca');
  expect(last()).toMatch(/^Scrivi anche il nome/);
  delete deps.people;
  await write('/cerca hanks');
  expect(last()).toBe('Questa ricerca ha bisogno di Plex.');
});

it('obeys only the administrators, in their channel', async () => {
  const { api, data, press, write } = setup();
  await write('/cerca hanks', '-1002');
  await write('/cerca@altro_bot hanks');
  await press('fp:Q2:a:0', { user: 2 });
  await press('fp:Q2:a:0', { chat: '-1002' });
  expect(await write('/cercare hanks')).toBe(false);
  expect(data.queries).toHaveLength(0);
  expect(api.sendMessage).not.toHaveBeenCalled();
});
