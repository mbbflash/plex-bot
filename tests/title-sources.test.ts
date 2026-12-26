import { searchTitles, type TitleCatalog, type TitleMatch } from '../src/domain/title-catalog';
import type { TvEpisodeCatalog } from '../src/domain/tv-catalog';
import { ImdbTitles } from '../src/infrastructure/imdb-titles';
import { createTitleCatalog, switchedTvCatalog } from '../src/infrastructure/titles';
import { ANNA, askBot } from './support/ask-bot';
import { film, series } from './support/ask-titles';

const { seasons: _seasons, ...imdbSeries } = {
  ...series,
  ref: { type: 'series' as const, imdb: series.ref.imdb },
};
const fromTmdb: TitleMatch = { ref: { type: 'movie', tmdb: 7 }, title: 'Dune', year: 2021 };

const sources = (enabled = true) => {
  const state = { enabled };
  const imdb = {
    search: jest.fn<Promise<TitleMatch[] | undefined>, [string]>(async () => [film()]),
    details: jest.fn(async (ref) => (ref.type === 'series' ? imdbSeries : undefined)),
  } satisfies TitleCatalog;
  const tmdb = {
    search: jest.fn<Promise<TitleMatch[] | undefined>, [string]>(async () => [fromTmdb]),
    details: jest.fn(async (ref) =>
      ref.type === 'series' ? series : { ...film(), ref: { ...film().ref, imdb: 'tt1160419' } }
    ),
  } satisfies TitleCatalog;
  const catalog = createTitleCatalog('key', { enabled: async () => state.enabled }, imdb, tmdb);
  return { state, imdb, tmdb, catalog };
};

it('never calls TMDB when IMDb knows the title', async () => {
  const { catalog, imdb, tmdb } = sources();
  expect(await catalog.search('dune')).toEqual([film()]);
  imdb.details.mockResolvedValueOnce(film() as never);
  expect(await catalog.details(film().ref)).toEqual(film());
  expect(tmdb.search).not.toHaveBeenCalled();
  expect(tmdb.details).not.toHaveBeenCalled();
});

it.each([[[]], [undefined]])('asks TMDB when IMDb answers %j', async (answer) => {
  const { catalog, imdb, tmdb } = sources();
  imdb.search.mockResolvedValue(answer);
  expect(await catalog.search('dune')).toEqual([fromTmdb]);
  tmdb.search.mockResolvedValue(undefined);
  expect(await catalog.search('dune')).toEqual(answer);
});

it('finishes with IMDb before calling TMDB for a title with its year', async () => {
  const { catalog, imdb, tmdb } = sources();
  imdb.search.mockImplementation(async (text) => (text === 'dune' ? [film()] : []));
  expect(await searchTitles(catalog, 'dune 2021')).toEqual([film()]);
  expect(tmdb.search).not.toHaveBeenCalled();
});

it('reads released seasons from TMDB and survives without it', async () => {
  const { catalog, tmdb } = sources();
  expect((await catalog.details(series.ref))?.seasons).toHaveLength(4);
  tmdb.details.mockResolvedValue(undefined as never);
  expect(await catalog.details(series.ref)).toEqual(imdbSeries);
});

it('makes no TMDB call at all while it is off', async () => {
  const { catalog, state, imdb, tmdb } = sources(false);
  imdb.search.mockResolvedValue([]);
  expect(await catalog.search('dune')).toEqual([]);
  expect(await catalog.details(series.ref)).toEqual(imdbSeries);
  expect(await catalog.details(fromTmdb.ref)).toBeUndefined();
  expect(tmdb.search).not.toHaveBeenCalled();
  expect(tmdb.details).not.toHaveBeenCalled();
  state.enabled = true;
  expect(await catalog.search('dune')).toEqual([fromTmdb]);
});

it('switches the detailed season screens at once', async () => {
  const seasons = jest.fn().mockResolvedValue(new Map());
  const full = {
    series: jest.fn().mockResolvedValue({ title: 'x' }),
    season: jest.fn().mockResolvedValue({ season: 1 }),
    seasons,
  } as unknown as Required<TvEpisodeCatalog>;
  let enabled = false;
  const catalog = switchedTvCatalog(full, { enabled: async () => enabled });
  expect(await catalog.series('tt1')).toBeUndefined();
  expect(await catalog.season('tt1', 1)).toBeUndefined();
  expect(await catalog.seasons!('tt1', [1])).toBeUndefined();
  expect(full.series).not.toHaveBeenCalled();
  expect(seasons).not.toHaveBeenCalled();
  enabled = true;
  expect(await catalog.series('tt1')).toEqual({ title: 'x' });
  expect(await catalog.season('tt1', 1)).toEqual({ season: 1 });
  expect(await catalog.seasons!('tt1', [1])).toEqual(new Map());
});

it('goes on from a TMDB card after TMDB is turned off', async () => {
  const { catalog, state, imdb } = sources();
  imdb.search.mockResolvedValueOnce([]);
  const chat = askBot(catalog);
  await chat.film('dune');
  expect(chat.last(ANNA).text).toContain('Dune\nFilm del 2021\n');
  state.enabled = false;
  imdb.search.mockResolvedValue([film(), film('Dune', 'tt0087182', 1984)]);
  await chat.tap('Non è questo');
  expect(chat.last(ANNA).text).toContain('Dune\nFilm del 1984\n');
  await chat.tap('Chiedi questo film');
  expect(chat.requests[0]).toMatchObject({ id: 'imdb.com/title/tt0087182' });
});

it('keeps a card from IMDb working after TMDB is turned on', async () => {
  const { catalog, state, tmdb } = sources(false);
  const chat = askBot(catalog);
  await chat.film('dune');
  state.enabled = true;
  await chat.tap('Chiedi questo film');
  expect(chat.requests).toHaveLength(1);
  expect(tmdb.details).not.toHaveBeenCalled();
});

it('asks TMDB when IMDb knows only titles of the other kind', async () => {
  const { catalog, tmdb } = sources();
  const imdb = new ImdbTitles(
    jest.fn(async () => new Response('x({"d":[{"l":"Dune","id":"tt1","q":"TV series"}]})'))
  );
  const mixed = createTitleCatalog('key', { enabled: async () => true }, imdb, tmdb);
  expect(await mixed.search('dune', 'series')).toHaveLength(1);
  expect(tmdb.search).not.toHaveBeenCalled();
  expect(await mixed.search('dune', 'movie')).toEqual([fromTmdb]);
  expect(tmdb.search).toHaveBeenCalledWith('dune', 'movie');
  expect(await catalog.search('dune')).toEqual([film()]);
});
