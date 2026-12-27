import { askBot } from './support/ask-bot';
import { film, onPlex, series } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const page = (imdb: string) => `https://www.imdb.com/it/title/${imdb}/`;
const proposed = (imdb: string, length: number) => ({
  link_preview_options: { url: page(imdb), prefer_large_media: true, show_above_text: true },
  entities: expect.arrayContaining([
    { type: 'bold', offset: 0, length },
    { type: 'text_link', offset: 0, length, url: page(imdb) },
  ]),
});
const none = { is_disabled: true };

it('shows the Italian IMDb page large on a proposal and small at the end', async () => {
  const chat = askBot();
  chat.world.matches = [film(), film('Dune', 'tt0087182', 1984)];
  await chat.write('Dune');
  expect(chat.last()).toMatchObject(proposed('tt1160419', 4));
  await chat.tap('No, un altro');
  const card = chat.last();
  expect(card).toMatchObject(proposed('tt0087182', 4));
  await chat.tap('Sì, è questo');
  expect(chat.last().link_preview_options).toEqual({
    url: page('tt0087182'),
    prefer_small_media: true,
  });
  // La scheda a cui si è risposto non perde la locandina.
  expect(card.link_preview_options).toMatchObject({ url: page('tt0087182') });
});

it('shows no preview on questions', async () => {
  const chat = askBot();
  chat.world.matches = [series];
  chat.world.details = series;
  chat.world.plex = onPlex({ 1: [1] });
  await chat.write('/start');
  expect(chat.last().link_preview_options).toEqual(none);
  await chat.series('the bear');
  await chat.tap('Sì, è questa');
  expect(chat.last().link_preview_options).toEqual(none);
});

it('has no link when the catalogue cannot give the IMDb ID', async () => {
  const chat = askBot();
  chat.world.matches = [{ ref: { type: 'movie', tmdb: 5 }, title: 'Raro' }];
  await chat.film('raro');
  expect(chat.last()).toMatchObject({
    text: 'Raro\nDi questo titolo non trovo i dati che mi servono.',
    link_preview_options: none,
    entities: [{ type: 'bold', offset: 0, length: 4 }],
  });
  await chat.tap('Un altro titolo');
  expect(chat.last().text).toContain('film in modo più preciso');
});
