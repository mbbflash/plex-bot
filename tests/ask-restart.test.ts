import { ANNA, askBot } from './support/ask-bot';
import { film, filmOnPlex, onPlex, series } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const RESTART = '🏠 Ricomincia';
const BACK = '⬅️ Indietro';
const world = () => {
  const chat = askBot();
  chat.world.matches = [film(), series];
  chat.world.details = series;
  chat.world.plex = onPlex({ 1: [1] });
  return chat;
};
type Chat = ReturnType<typeof world>;
const lastRow = (chat: Chat, message = chat.last()) =>
  (message.reply_markup?.inline_keyboard?.at(-1) ?? []).map((button) => button.text);
/** L'ultimo messaggio con dei pulsanti: sotto può esserci una domanda, che non può averne. */
const screenWithButtons = (chat: Chat) =>
  chat.screen.findLast((item) => item.chat.id === ANNA && item.reply_markup?.inline_keyboard)!;

it('ends every screen of a series with the same way out', async () => {
  const chat = world();
  await chat.series('the bear');
  expect(lastRow(chat)).toEqual(['Non è questa', RESTART]);
  await chat.tap('Mi serve altro');
  expect(lastRow(chat)).toEqual([BACK, RESTART]);
  for (const button of ['Un’altra stagione', 'Avvisami dei nuovi episodi', 'C’è un problema']) {
    await chat.tap(button);
    expect(lastRow(chat)).toEqual([BACK, RESTART]);
    await chat.tap(BACK);
    expect(lastRow(chat)).toEqual(['Non è questa', RESTART]);
    await chat.tap('Mi serve altro');
  }
  await chat.tap('Avvisami dei nuovi episodi');
  await chat.tap('Non avvisarmi più');
  expect(lastRow(chat)).toEqual([BACK, RESTART]);
  await chat.tap(BACK);
  await chat.tap('Chiedi la stagione 2');
  expect(lastRow(chat)).toEqual([RESTART]);
  await chat.tap('Annulla la richiesta');
  expect(lastRow(chat)).toEqual([RESTART]);
});

it('goes back from further seasons to the first ones', async () => {
  const chat = world();
  chat.world.details = undefined;
  await chat.series('the bear');
  await chat.tap('Mi serve altro');
  await chat.tap('Un’altra stagione');
  await chat.tap('Altre stagioni');
  expect(chat.buttons()).not.toContain('Stagione 1');
  await chat.tap(BACK);
  expect(chat.buttons()).toContain('Stagione 1');
});

it('gives a way out from help, requests, a problem and a search that is down', async () => {
  const chat = world();
  await chat.write('Aiuto');
  expect(lastRow(chat)).toEqual([RESTART]);
  await chat.tap('Un film o una serie ha un problema');
  expect(chat.buttons()).toEqual(['Film', 'Serie TV / Anime', BACK, RESTART]);
  await chat.write('Le mie richieste');
  expect(lastRow(chat)).toEqual([RESTART]);
  chat.world.plex = filmOnPlex;
  await chat.film('dune');
  await chat.tap('Ha un problema');
  await chat.tap('Altro');
  expect(lastRow(chat, screenWithButtons(chat))).toEqual([BACK, RESTART]);
  expect(chat.last().text).toContain('Altrimenti è tutto a posto così.');
  chat.world.matches = undefined;
  await chat.film('dune');
  expect(chat.buttons()).toEqual(['Riprova', RESTART]);
  chat.world.matches = [film()];
  await chat.tap('Riprova');
  expect(chat.last().text).toContain('Dune\nFilm del 2021');
});

it('starts again without touching what was asked', async () => {
  const chat = world();
  chat.world.plex = { status: 'absent' };
  await chat.film('dune');
  await chat.tap('Chiedi questo film');
  const before = JSON.stringify(chat.requests);
  const card = chat.last();
  const { text } = card;
  await chat.tap(RESTART);
  expect(JSON.stringify(chat.requests)).toBe(before);
  expect(card.text).toBe(text);
  // Il primo messaggio riporta i bottoni fissi, il secondo ha la scelta anche per chi non li vede.
  expect(chat.screen.at(-2)).toMatchObject({
    text: 'Ricominciamo. Le richieste che hai già fatto restano valide.',
    reply_markup: { is_persistent: true },
  });
  expect(chat.buttons()).toEqual(['Film', 'Serie TV / Anime']);
  await chat.tap('Serie TV / Anime');
  expect(chat.last().text).toContain('qual è il titolo della serie');
});

it.each(['indietro', 'Ricomincia', RESTART, 'Menù', 'torna indietro'])(
  'starts again when someone writes %s',
  async (typed) => {
    const chat = world();
    await chat.write('Film');
    await chat.answer(typed);
    expect(chat.last().text).toBe('Che cosa cerchi?');
    expect(chat.search).not.toHaveBeenCalled();
  }
);

it('changes the kind with one tap before the title is written', async () => {
  const chat = world();
  await chat.write('Film');
  expect(screenWithButtons(chat).text).toBe('🎬 Stai cercando un film.');
  await chat.tap('Cerco una serie TV o un anime');
  expect(chat.last().text).toContain('qual è il titolo della serie');
  await chat.answer('the bear');
  expect(chat.last().text).toContain('The Bear\nSerie TV del 2022');
});

it('looks for the same title in the other kind without writing it again', async () => {
  const chat = world();
  chat.world.matches = [series];
  await chat.film('the bear');
  expect(screenWithButtons(chat).text).toBe('Non trovo nessun film con questo titolo.');
  await chat.tap('Cerco una serie TV o un anime');
  expect(chat.last().text).toContain('The Bear\nSerie TV del 2022');
  expect(chat.screen.at(-2)).toMatchObject({ reply_markup: { is_persistent: true } });
  await chat.tap('Non è questa');
  expect(screenWithButtons(chat).text).toBe('Non ho altre serie da proporti.');
  chat.world.matches = [film('The Bear', 'tt1', 2010)];
  await chat.tap('Cerco un film');
  expect(chat.last().text).toContain('The Bear\nFilm del 2010');
});
