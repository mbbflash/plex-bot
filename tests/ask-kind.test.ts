import { ANNA, askBot } from './support/ask-bot';
import { film, series } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const HOME = '🏠 Torna all’inizio';
const movie = film('The Bear', 'tt1', 2010);
const chatWithBoth = () => {
  const chat = askBot();
  chat.world.matches = [series, movie];
  chat.world.details = series;
  return chat;
};

it('starts with one question and then asks only for the title', async () => {
  const chat = chatWithBoth();
  await chat.write('/start');
  expect(chat.last().text).toBe(
    'Ciao! Ti aiuto a trovare film e serie su Plex.\n\nChe cosa cerchi?'
  );
  expect(chat.buttons()).toEqual(['Film', 'Serie TV / Anime', 'Richieste e aiuto']);
  await chat.tap('Film');
  expect(chat.last().text).toBe('🎬 Scrivimi qui sotto il titolo del film.');
  expect(chat.last().reply_markup).toMatchObject({ force_reply: true });
  await chat.answer('the bear');
  expect(chat.last().text).toContain('The Bear\nFilm del 2010\n');
  await chat.series('the bear');
  expect(chat.last().text).toContain('The Bear\nSerie TV del 2022\n');
});

it('uses the kind as a preference: a wrong choice still reaches the title', async () => {
  const chat = chatWithBoth();
  chat.world.matches = [series];
  await chat.film('the bear');
  expect(chat.last().text).toContain('The Bear\nSerie TV del 2022\n');
  expect(chat.buttons()).toEqual(['Sì, è questa', 'No, un’altra']);
});

it('proposes a title at once when the person writes it first', async () => {
  const chat = chatWithBoth();
  await chat.write('the bear');
  expect(chat.last().text).toContain('Serie TV del 2022\n');
  await chat.tap('No, un’altra');
  expect(chat.last().text).toContain('Film del 2010\n');
  await chat.tap('Sì, è questo');
  expect(chat.requests).toHaveLength(1);
});

it('proposes one title at a time in the same message, then asks to write it better', async () => {
  const chat = askBot();
  chat.world.matches = [film(), film('Dune', 'tt0087182', 1984)];
  await chat.film('dune');
  const card = chat.last();
  expect(card.text).toContain('Film del 2021\n');
  await chat.tap('No, un altro');
  expect(chat.last().message_id).toBe(card.message_id);
  expect(card.text).toContain('Film del 1984\n');
  await chat.tap('No, un altro');
  expect(chat.last().text).toMatch(/^Non ho altri titoli da proporti\.\n\n.*film in modo più prec/);
  chat.world.matches = [film('Dune', 'tt3', 1990)];
  await chat.answer('dune 1990');
  expect(chat.last().text).toContain('Film del 1990\n');
});

it('goes past namesakes of the same year', async () => {
  const chat = askBot();
  chat.world.matches = [film('Dune', 'tt1'), film('Dune', 'tt2'), film('Dune', 'tt3', 1984)];
  await chat.film('dune');
  await chat.tap('No, un altro');
  await chat.tap('No, un altro');
  expect(chat.last().text).toContain('Film del 1984\n');
});

it('asks again once, then sends to a person', async () => {
  const chat = chatWithBoth();
  chat.world.matches = [];
  await chat.series('the beer');
  expect(chat.last().text).toBe(
    'Non trovo “the beer”.\n\nControlla com’è scritta la serie e mandamela di nuovo.'
  );
  // Senza citare la domanda, il tipo resta comunque quello scelto.
  chat.world.matches = [movie, series];
  await chat.write('the bear');
  expect(chat.last().text).toContain('Serie TV del 2022\n');

  chat.world.matches = [];
  await chat.series('the beer');
  await chat.answer('the beeer');
  expect(chat.last().text).toContain('Non trovo nemmeno questo.');
  expect(chat.buttons()).toContain(HOME);
});

it('reads an IMDb link whatever was chosen', async () => {
  const chat = chatWithBoth();
  chat.world.matches = [series];
  for (const send of [chat.write, chat.film]) {
    await send('https://www.imdb.com/it/title/tt14452776/');
    expect(chat.last().text).toContain('The Bear\nSerie TV');
  }
});

it('still answers the questions sent before this layout', async () => {
  const chat = chatWithBoth();
  await chat.write('the bear', ANNA, {
    reply_to_message: { text: 'Ok, qual è il titolo del film?', from: { is_bot: true } },
  });
  expect(chat.last().text).toContain('Film del 2010\n');
  await chat.write('Serie TV / Anime');
  expect(chat.screen.at(-2)).toMatchObject({ reply_markup: { remove_keyboard: true } });
  expect(chat.last().text).toBe('📺 Scrivimi qui sotto il titolo della serie o dell’anime.');
});

it('says when the search is down and tries the same title again', async () => {
  const chat = chatWithBoth();
  await chat.film('the bear');
  chat.world.matches = undefined;
  await chat.tap('No, un altro');
  expect(chat.last().text).toContain('Ora non riesco a cercare');
  await chat.film('the bear');
  expect(chat.buttons()).toEqual(['Riprova', HOME]);
  chat.world.matches = [movie];
  await chat.tap('Riprova');
  expect(chat.last().text).toContain('Film del 2010\n');
});
