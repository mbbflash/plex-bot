import { ANNA, askBot } from './support/ask-bot';
import { film, series } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const movie = film('The Bear', 'tt1', 2010);
const chatWithBoth = () => {
  const chat = askBot();
  chat.world.matches = [series, movie];
  chat.world.details = series;
  return chat;
};

it('asks for the kind, then for the title, and searches only that kind', async () => {
  const chat = chatWithBoth();
  await chat.write('/start');
  expect(chat.last().reply_markup).toMatchObject({
    keyboard: [
      [{ text: 'Film' }, { text: 'Serie TV / Anime' }],
      [{ text: 'Le mie richieste' }, { text: 'Aiuto' }],
    ],
  });
  await chat.write('Film');
  expect(chat.last().text).toBe('Ok, qual è il titolo del film?');
  expect(chat.last().reply_markup).toMatchObject({ force_reply: true });
  await chat.answer('the bear');
  expect(chat.last().text).toContain('The Bear\nFilm del 2010\n');
  // Il messaggio prima della scheda riporta i bottoni fissi, nascosti dalla domanda.
  expect(chat.screen.at(-2)).toMatchObject({
    text: 'Cerco il titolo…',
    reply_markup: { is_persistent: true },
  });
  await chat.series('the bear');
  expect(chat.last().text).toContain('The Bear\nSerie TV del 2022\n');
});

it('asks only for the kind when the title comes first', async () => {
  const chat = chatWithBoth();
  await chat.write('the bear');
  expect(chat.search).not.toHaveBeenCalled();
  expect(chat.last().text).toBe('È un film o una serie?');
  const question = chat.last().message_id;
  await chat.tap('Film');
  expect(chat.last().text).toContain('Film del 2010\n');
  expect(chat.last().message_id).toBe(question);
  await chat.tap('Chiedi questo film');
  expect(chat.requests).toHaveLength(1);
});

it('proposes one title at a time and then asks to write it better', async () => {
  const chat = askBot();
  chat.world.matches = [film(), film('Dune', 'tt0087182', 1984)];
  await chat.film('dune');
  expect(chat.last().text).toContain('Film del 2021\n');
  await chat.tap('Non è questo');
  expect(chat.last().text).toContain('Film del 1984\n');
  const card = chat.last();
  await chat.tap('Non è questo');
  expect(chat.screen.at(-2)?.text).toBe('Non ho altri film da proporti.');
  expect(chat.last().text).toContain('film in modo più preciso');
  expect(card.text).toContain('Film del 1984\n');
  chat.world.matches = [film('Dune', 'tt3', 1990)];
  await chat.answer('dune 1990');
  expect(chat.last().text).toContain('Film del 1990\n');
});

it('goes past namesakes of the same year', async () => {
  const chat = askBot();
  chat.world.matches = [film('Dune', 'tt1'), film('Dune', 'tt2'), film('Dune', 'tt3', 1984)];
  await chat.film('dune');
  await chat.tap('Non è questo');
  await chat.tap('Non è questo');
  expect(chat.last().text).toContain('Film del 1984\n');
});

it('keeps the kind when nothing is found and the title is written again', async () => {
  const chat = chatWithBoth();
  chat.world.matches = [movie];
  await chat.series('the bear');
  expect(chat.screen.at(-2)?.text).toContain('Non trovo nessuna serie');
  chat.world.matches = [movie, series];
  await chat.answer('the bear');
  expect(chat.last().text).toContain('Serie TV del 2022\n');
});

it('reads an IMDb link without asking for the kind', async () => {
  const chat = chatWithBoth();
  chat.world.matches = [series];
  await chat.write('https://www.imdb.com/it/title/tt14452776/');
  expect(chat.last().text).toContain('The Bear\nSerie TV');
  await chat.film('https://www.imdb.com/it/title/tt14452776/');
  expect(chat.last().text).toContain('The Bear\nSerie TV');
});

it('asks for the title again when the message with it is gone', async () => {
  const chat = chatWithBoth();
  await chat.write('the bear');
  chat.last().reply_parameters = undefined;
  await chat.tap('Serie TV / Anime');
  expect(chat.last(ANNA).text).toContain('qual è il titolo della serie');
});

it('stops proposing when the search is down', async () => {
  const chat = chatWithBoth();
  await chat.film('the bear');
  chat.world.matches = undefined;
  await chat.tap('Non è questo');
  expect(chat.last().text).toContain('Ora non riesco a cercare');
});
