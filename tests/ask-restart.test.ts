import { setContacts } from '../src/bot/contact';
import { ANNA, askBot, LOG } from './support/ask-bot';
import { film, onPlex, series } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const HOME = '🏠 Torna all’inizio';
const world = () => {
  const chat = askBot();
  chat.world.matches = [film(), series];
  chat.world.details = series;
  chat.world.plex = { status: 'absent' };
  return chat;
};
type Chat = ReturnType<typeof world>;
const withButtons = (chat: Chat) =>
  chat.screen.filter(
    (item) => item.chat.id === ANNA && item.reply_markup?.inline_keyboard?.flat().length
  );

it('starts again without touching what was asked', async () => {
  const chat = world();
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  const before = JSON.stringify(chat.requests);
  const done = chat.last();
  const { text } = done;
  await chat.tap(HOME);
  expect(JSON.stringify(chat.requests)).toBe(before);
  expect(done.text).toBe(text);
  expect(chat.last().text).toBe('Che cosa cerchi?');
  await chat.tap('Serie TV / Anime');
  expect(chat.last().text).toContain('il titolo della serie');
});

it.each(['indietro', 'Ricomincia', HOME, 'Menù', 'torna all’inizio'])(
  'starts again when someone writes %s',
  async (typed) => {
    const chat = world();
    await chat.write('/start');
    await chat.tap('Film');
    await chat.answer(typed);
    expect(chat.last().text).toBe('Che cosa cerchi?');
    expect(chat.search).not.toHaveBeenCalled();
  }
);

it('leaves buttons only on the last screen', async () => {
  const chat = world();
  chat.world.plex = onPlex({ 1: [1] });
  await chat.write('/start');
  await chat.write('/start');
  expect(withButtons(chat)).toHaveLength(1);
  await chat.write('the bear');
  await chat.tap('Sì, è questa');
  expect(withButtons(chat)).toEqual([chat.last()]);
  await chat.write('dune');
  expect(withButtons(chat)).toEqual([chat.last()]);
  await chat.write('/aiuto');
  await chat.tap('Le mie richieste');
  expect(withButtons(chat)).toEqual([chat.last()]);
});

it('understands a yes and a no written by hand', async () => {
  const chat = world();
  await chat.write('dune');
  await chat.write('No');
  expect(chat.last().text).toContain('The Bear\nSerie TV');
  await chat.write('sì');
  expect(chat.last().text).toContain('✅ Fatto!');
  expect(chat.requests).toHaveLength(1);
  await chat.redeliver();
  expect(chat.last().text).toContain('Tutto a posto.');
  expect(chat.requests).toHaveLength(1);
  expect(chat.search).toHaveBeenCalledTimes(2);
});

it('answers politely when there is nothing to confirm', async () => {
  const chat = world();
  await chat.write('dune');
  await chat.tap('Sì, è questo');
  for (const typed of ['Grazie!', 'ok', 'ok grazie mille', 'sì', '👍']) {
    await chat.write(typed);
    expect(chat.last().text).toContain('Tutto a posto.');
    expect(chat.buttons()).toEqual([HOME]);
  }
  expect(chat.search).toHaveBeenCalledTimes(1);
  await chat.write('Ciao!');
  expect(chat.last().text).toContain('Ciao! Ti aiuto');
  // Dopo la domanda del titolo, invece, la stessa parola può essere un titolo.
  await chat.film('Ciao');
  expect(chat.search).toHaveBeenLastCalledWith('Ciao');
});

it('reminds of the question instead of closing it on a thank you', async () => {
  const chat = world();
  await chat.write('dune');
  await chat.write('grazie');
  expect(chat.last().text).toContain('Manca solo la tua risposta.');
  await chat.write('ok');
  expect(chat.requests).toHaveLength(1);
});

it('forgets an old question when someone writes without answering it', async () => {
  const chat = world();
  await chat.write('/aiuto');
  await chat.tap('Qualcosa non funziona');
  await chat.tap('Un titolo ha un problema');
  const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60 * 60_000);
  await chat.write('dune');
  now.mockRestore();
  expect(chat.last().text).toContain('lo chiedo io a Matteo');
});

it('answers a photo or a voice message instead of staying silent', async () => {
  const chat = world();
  await chat.write('', ANNA, { voice: { file_id: 'x' } });
  expect(chat.last().text).toContain('leggo solo il testo');
  expect(chat.buttons()).toEqual([HOME]);
});

it('keeps requests, problems and Plex together under one button', async () => {
  const chat = world();
  setContacts({ owner: 'https://example.test/uno' });
  await chat.write('/start');
  await chat.tap('Richieste e aiuto');
  expect(chat.buttons()).toEqual(['Le mie richieste', 'Qualcosa non funziona', HOME]);
  await chat.tap('Qualcosa non funziona');
  expect(chat.buttons()).toEqual(['Plex non si apre', 'Un titolo ha un problema', HOME]);
  await chat.tap('Plex non si apre');
  setContacts();
  expect(chat.last().text).toContain('non riesco a controllare Plex');
  expect(chat.buttons()).toEqual(['Scrivi a Matteo', HOME]);
});

it('sends to Matteo after two titles that cannot be found', async () => {
  const chat = world();
  setContacts({ owner: 'https://example.test/uno' });
  chat.world.matches = [];
  await chat.film('zzz');
  await chat.answer('zzzz');
  setContacts();
  expect(chat.buttons()).toEqual(['Scrivi a Matteo', HOME]);
});

it('never touches the card of an administrator, even from a modified client', async () => {
  const chat = world();
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  const before = JSON.stringify(chat.last(LOG));
  await chat.press({ message: chat.last(LOG), data: 'a:o:-:-' });
  await chat.press({ message: chat.last(LOG), data: 'a:y:m:tt1160419' });
  expect(JSON.stringify(chat.last(LOG))).toBe(before);
});
