import { askBot } from './support/ask-bot';
import { film, onPlex, series } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const linked = (imdb: string, length: number) => {
  const url = `https://www.imdb.com/it/title/${imdb}/`;
  return {
    link_preview_options: { url, prefer_large_media: true, show_above_text: true },
    entities: [
      { type: 'bold', offset: 0, length },
      { type: 'text_link', offset: 0, length, url },
    ],
  };
};

it('keeps the Italian IMDb preview and link on a film card after every tap', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await chat.film('dune');
  expect(chat.last()).toMatchObject(linked('tt1160419', 4));
  for (const button of ['Chiedi questo film', 'Annulla la richiesta', 'Ho cambiato idea']) {
    await chat.tap(button);
    expect(chat.last()).toMatchObject(linked('tt1160419', 4));
  }
});

it('changes the preview with the next title and shows none on a question', async () => {
  const chat = askBot();
  chat.world.matches = [film(), film('Dune', 'tt0087182', 1984)];
  await chat.write('Dune');
  expect(chat.last().link_preview_options).toEqual({ is_disabled: true });
  await chat.tap('Film');
  expect(chat.last()).toMatchObject(linked('tt1160419', 4));
  await chat.tap('Non è questo');
  expect(chat.last()).toMatchObject(linked('tt0087182', 4));
});

it('keeps the preview through the series cards and in the details of a request', async () => {
  const chat = askBot();
  chat.world.matches = [series];
  chat.world.details = series;
  chat.world.plex = onPlex({ 1: [1] });
  const card = linked(series.ref.imdb, series.title.length);
  await chat.series('the bear');
  expect(chat.last()).toMatchObject(card);
  for (const button of [
    'Mi serve altro',
    'C’è un problema',
    '⬅️ Indietro',
    'Chiedi la stagione 2',
  ]) {
    await chat.tap(button);
    expect(chat.last()).toMatchObject(card);
  }
  await chat.write('/richieste');
  expect(chat.last().link_preview_options).toEqual({ is_disabled: true });
  await chat.tap('The Bear, stagione 2');
  expect(chat.last()).toMatchObject(card);
});

it('has no link when the catalogue cannot give the IMDb ID', async () => {
  const chat = askBot();
  chat.world.matches = [{ ref: { type: 'movie', tmdb: 5 }, title: 'Raro' }];
  await chat.film('raro');
  expect(chat.last().text).toContain('Raro\nDi questo titolo non trovo i dati');
  expect(chat.last()).toMatchObject({
    link_preview_options: { is_disabled: true },
    entities: [{ type: 'bold', offset: 0, length: 4 }],
  });
  expect(chat.last().entities).toHaveLength(1);
  await chat.tap('Non è questo');
  expect(chat.last().text).toContain('film in modo più preciso');
});
