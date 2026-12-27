import { ADMIN, ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { film } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

const ALL = '✅ Chiudi tutti e avvisa';
const library = (...ids: number[]) => new Map(ids.map((id) => [`tt${id}`, []]));
/** Un bot a cui Anna ha chiesto questi film; `announce` dice quanti messaggi sono partiti. */
const requested = async (...ids: number[]) => {
  const chat = askBot();
  const ask = async (id: number, from = ANNA) => {
    chat.world.matches = [film(`Film ${id}`, `tt${id}`)];
    await chat.film('film', from);
    await chat.tap('Sì, è questo', from);
  };
  for (const id of ids) {
    await ask(id);
  }
  const announce = async () => {
    const before = chat.screen.length;
    await chat.bot.announceArrivals();
    return chat.screen.length - before;
  };
  const statuses = () => chat.requests.map(({ status }) => status ?? '');
  return { chat, ask, announce, statuses };
};

it('proposes the requested films found on Plex, without closing anything', async () => {
  const { chat, ask, announce, statuses } = await requested(1, 2, 3);
  await ask(2, BRUNO);
  expect(await announce()).toBe(0);
  chat.world.films = library(1, 2, 50);
  const plexChecks = chat.find.mock.calls.length;
  expect(await announce()).toBe(1);
  expect(chat.last(LOG).text).toBe(
    '👀 Questi film chiesti ora sono su Plex\n\n1. Film 1 · chiesto da 1 persona\n2. Film 2 · chiesto da 2 persone\n\nSe vanno bene, avviso io chi li aspetta.'
  );
  expect(chat.buttons(LOG)).toEqual([ALL, 'Solo 1', 'Solo 2', 'Non ancora']);
  expect(statuses()).toEqual(['', '', '']);
  expect(chat.find).toHaveBeenCalledTimes(plexChecks);
  // Ogni richiesta si propone una volta sola, anche se nessuno risponde e il bot riparte.
  expect(await announce()).toBe(0);
  await chat.redeliver({ restarted: true });
  chat.world.films = library(1, 2, 3);
  expect(await announce()).toBe(1);
  expect(chat.last(LOG).text).toContain('Questo film chiesto ora è su Plex\n\n1. Film 3');
  expect(chat.buttons(LOG)).toEqual(['✅ Chiudi e avvisa', 'Non ancora']);
});

it('closes one film, keeps the numbers still and then closes the rest', async () => {
  const { chat, announce, statuses } = await requested(1, 2, 3);
  chat.world.films = library(1, 2, 3);
  await announce();
  const first = chat.button('Solo 1', LOG);
  await chat.press(first, ADMIN);
  expect(statuses()).toEqual(['completata', '', '']);
  expect(chat.last().text).toContain('✅ È arrivato!\n\nFilm 1 è su Plex.');
  const list = chat.last(LOG);
  expect(list.text).toContain('1. Film 1 · ✅ chiuso\n2. Film 2 · chiesto da 1 persona');
  expect(chat.buttons(LOG)).toEqual([ALL, '✅ 1', 'Solo 2', 'Solo 3', 'Non ancora']);
  await chat.press(first, ADMIN);
  expect(statuses()).toEqual(['completata', '', '']);

  await chat.tap(ALL, ADMIN, LOG);
  expect(statuses()).toEqual(['completata', 'completata', 'completata']);
  expect(list.text).not.toContain('Se vanno bene');
  expect(chat.buttons(LOG)).toEqual([]);
  expect(chat.screen.filter(({ text }) => text.startsWith('✅ È arrivato!'))).toHaveLength(3);
  expect(chat.screen.some(({ text }) => text.startsWith('✅ Film 2 (2021)\nAggiunto'))).toBe(true);
});

it('leaves everything open with "Non ancora" and does not propose it again', async () => {
  const { chat, announce, statuses } = await requested(1);
  chat.world.films = library(1);
  await announce();
  await chat.tap('Non ancora', ADMIN, LOG);
  expect(chat.last(LOG).text).toContain('Non ancora. Quando vuoi li trovi in /aperte.');
  expect(chat.buttons(LOG)).toEqual([]);
  expect(statuses()).toEqual(['']);
  expect(await announce()).toBe(0);
});

it('obeys only administrators and does not touch a request refused meanwhile', async () => {
  const { chat, announce, statuses } = await requested(1, 2);
  chat.world.films = library(1, 2);
  await announce();
  const all = chat.button(ALL, LOG);
  await chat.press(all, ANNA);
  expect(statuses()).toEqual(['', '']);
  await chat.tap('❌ Rifiuta', ADMIN, LOG);
  await chat.tap('❌ Sì, rifiuta', ADMIN, LOG);
  await chat.press(all, ADMIN);
  expect(statuses()).toEqual(['completata', 'declinata']);
  expect(chat.screen.find(({ text }) => text.startsWith('👀'))?.text).toContain('❌ rifiutato');
  await chat.press({ ...all, message: { ...all.message, message_id: 1 } }, ADMIN);
  expect(chat.calls.at(-1)?.payload.text).toBe('Questo elenco è vecchio. Usa le schede dei film.');
});

it('stays within the outgoing calls of one execution', async () => {
  const { chat, announce, statuses } = await requested(1, 2, 3, 4, 5, 6);
  chat.world.films = library(1, 2, 3, 4, 5, 6);
  await announce();
  expect(chat.last(LOG).text).toContain('5. Film 5');
  expect(chat.last(LOG).text).not.toContain('Film 6');
  chat.calls.length = 0;
  await chat.tap(ALL, ADMIN, LOG);
  expect(statuses().filter(Boolean)).toHaveLength(5);
  // Permesso, risposta, messaggio, e per ogni film la scheda e un avviso.
  expect(chat.calls).toHaveLength(3 + 5 * 2);
  expect(await announce()).toBe(1);
});
