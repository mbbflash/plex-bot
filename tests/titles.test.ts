import {
  bareTitle,
  parseTitleRef,
  searchTitles,
  splitYear,
  type TitleMatch,
} from '../src/domain/title-catalog';
import { asked, questions } from '../src/bot/ask/texts';
import { seasonNeed, seriesPlan } from '../src/domain/series-plan';
import { ImdbTitles } from '../src/infrastructure/imdb-titles';
import { releasedSeasons, TmdbTitles } from '../src/infrastructure/tmdb-titles';
import { film, onPlex, upTo } from './support/ask-titles';

const respond = (body: unknown, ok = true) =>
  jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>().mockImplementation(
    async () =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status: ok ? 200 : 503,
      })
  );

const order = async (text: string, ...matches: ReturnType<typeof film>[]) =>
  (await searchTitles({ search: async () => matches, details: async () => undefined }, text))?.map(
    ({ ref }) => ref.imdb
  );

describe('order of the proposals', () => {
  it('puts the exact title first and keeps the order of the catalogue for the others', async () => {
    const wonderful = film('It’s a Wonderful Life', 'tt1', 1946);
    expect(await order('it', wonderful, film('It', 'tt2'), film('It Follows', 'tt3'))).toEqual([
      'tt2',
      'tt1',
      'tt3',
    ]);
    expect(await order('amelie', film('Altro', 'tt1'), film('Amélie!', 'tt2'))).toEqual([
      'tt2',
      'tt1',
    ]);
    expect(await order('office', film('Office Space', 'tt1'), film('The Office', 'tt2'))).toEqual([
      'tt2',
      'tt1',
    ]);
  });
  it('trusts the catalogue for an Italian title it returns in English', async () => {
    const godfather = film('The Godfather', 'tt1');
    const similar = film('3 Supermen contro il Padrino', 'tt2');
    expect(await order('il padrino', godfather, similar)).toEqual(['tt1', 'tt2']);
  });
  it('uses the year written after the title', async () => {
    expect(await order('dune 1984', film('Dune', 'tt1'), film('Dune', 'tt2', 1984))).toEqual([
      'tt2',
      'tt1',
    ]);
  });
});

it('reads a trailing year only when the plain search finds nothing', async () => {
  const search = jest.fn(async (text: string) =>
    text === 'dune' ? [film(), film('Dune', 'tt0087182', 1984)] : []
  );
  const catalog = { search, details: async () => undefined };
  expect(await searchTitles(catalog, 'dune 1984')).toEqual([film('Dune', 'tt0087182', 1984)]);
  expect(await searchTitles(catalog, 'dune 1999')).toHaveLength(2);
});

it('rejects malformed references', () => {
  expect(parseTitleRef('m', 'tt12.34')).toEqual({ type: 'movie', imdb: 'tt12', tmdb: 34 });
  expect(parseTitleRef('m', '')).toBeUndefined();
  expect(parseTitleRef('x', 'tt12')).toBeUndefined();
});

describe('IMDb suggestions', () => {
  const body =
    'imdb$dune({"v":1,"q":"dune","d":[{"l":"Dune","id":"tt1160419","q":"feature","y":2021,"i":["https://img/x.jpg",1,2]},{"l":"Dune gioco","id":"tt9","q":"video game"},{"l":"Tizio","id":"nm1"}]})';
  it('keeps films and series from the JSONP answer', async () => {
    const fetcher = respond(body);
    expect(await new ImdbTitles(fetcher).search('Dùne')).toEqual([film()]);
    expect(fetcher.mock.calls[0][0]).toBe('https://sg.media-imdb.com/suggests/d/dune.json');
  });
  it('tells an outage from an empty answer', async () => {
    expect(await new ImdbTitles(respond('', false)).search('dune')).toBeUndefined();
    expect(await new ImdbTitles(respond('imdb$x({"v":1})')).search('x')).toEqual([]);
  });
});

describe('TMDB titles', () => {
  it('searches films and series in Italian and caches the answer', async () => {
    const fetcher = respond({
      results: [
        { media_type: 'tv', id: 5, name: 'La casa di carta', first_air_date: '2017-05-02' },
        { media_type: 'tv', id: 7, name: 'La casa di carta', first_air_date: '' },
        { media_type: 'person', id: 6, name: 'Tizio' },
      ],
    });
    const titles = new TmdbTitles('key', fetcher);
    await titles.search('la casa di carta');
    expect(await titles.search('la casa di carta')).toEqual([
      { ref: { type: 'series', tmdb: 5 }, title: 'La casa di carta', year: 2017 },
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toContain('language=it-IT');
  });
  it('reads identity and released seasons with one call', async () => {
    const fetcher = respond({
      id: 5,
      name: 'Serie',
      external_ids: { imdb_id: 'tt5' },
      last_episode_to_air: { season_number: 2, episode_number: 3 },
      seasons: [
        { season_number: 0, episode_count: 4 },
        { season_number: 1, episode_count: 8 },
        { season_number: 2, episode_count: 10 },
        { season_number: 3, episode_count: 10 },
      ],
    });
    const details = await new TmdbTitles('key', fetcher).details({ type: 'series', tmdb: 5 });
    expect(details).toMatchObject({
      ref: { imdb: 'tt5', tmdb: 5 },
      seasons: [
        { season: 1, episodes: 8 },
        { season: 2, episodes: 3 },
      ],
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('does not guess releases without a last aired episode', () => {
    expect(releasedSeasons({ seasons: [{ season_number: 1, episode_count: 8 }] })).toBeUndefined();
  });
});

describe('series plan', () => {
  const released = [
    { season: 1, episodes: 8 },
    { season: 2, episodes: 10 },
  ];
  it('finds missing seasons and episodes', () => {
    expect(seriesPlan(onPlex({ 1: upTo(6) }), released)).toMatchObject({
      absent: [2],
      gap: { season: 1, episodes: [7, 8] },
    });
  });
  it('sees skipped seasons without a catalogue, unless seasons are years', () => {
    expect(seriesPlan(onPlex({ 1: [1], 4: [1] })).absent).toEqual([2, 3]);
    expect(seriesPlan(onPlex({ 2024: [1] })).absent).toEqual([]);
  });
  it('does not call episodes missing when the numbering does not match', () => {
    expect(seasonNeed(onPlex({ 1: upTo(20) }), 1, released).kind).toBe('present');
  });
});

it('separates the year in linear time', () => {
  expect(splitYear('Dune (2021)')).toEqual({ name: 'Dune', year: 2021 });
  expect(splitYear('Blade Runner, 2049')).toEqual({ name: 'Blade Runner', year: 2049 });
  expect(splitYear('1917')).toBeUndefined();
  expect(splitYear(' (2021)')).toBeUndefined();
  const startedAt = performance.now();
  const spaces = ' '.repeat(50_000);
  expect(splitYear(`a${spaces}b`)).toBeUndefined();
  expect(splitYear(`a${spaces}2021`)).toEqual({ name: 'a', year: 2021 });
  expect(performance.now() - startedAt).toBeLessThan(500);
});

const catalogOf = (...matches: TitleMatch[]) => ({
  search: async () => matches,
  details: async () => undefined,
});
const show = (title: string): TitleMatch => ({ ref: { type: 'series', imdb: 'tt9' }, title });

describe('titles written by people', () => {
  it.each([
    ['vorrei vedere dune', 'dune'],
    ['Ciao, avete il film Il padrino? grazie', 'padrino'],
    ['la serie the bear per favore', 'the bear'],
    ['Lost', 'Lost'],
    ['film', 'film'],
  ])('takes the title out of "%s"', (typed, title) => {
    expect(bareTitle(typed)).toBe(title);
  });

  it('removes those words only when the whole text finds nothing', async () => {
    const search = jest.fn(async (text: string) => (text === 'dune' ? [film()] : []));
    const catalog = { search, details: async () => undefined };
    expect(await searchTitles(catalog, 'vorrei vedere dune')).toEqual([film()]);
    search.mockClear();
    expect(await searchTitles(catalog, `x${' grazie'.repeat(12)}`)).toEqual([]);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('puts the chosen kind first and the best of the other kind right after', async () => {
    const [one, two] = [film('Money', 'tt1'), film('Heist', 'tt2')];
    const heist = show('Money Heist');
    const found = catalogOf(one, two, heist, show('Other'));
    expect((await searchTitles(found, 'la casa di carta', 'movie'))?.slice(0, 3)).toEqual([
      one,
      heist,
      two,
    ]);
  });

  it('starts from the other kind when only that one has the exact title', async () => {
    const lost = show('Lost');
    const found = catalogOf(film('Lost in Translation', 'tt1'), lost);
    expect((await searchTitles(found, 'lost', 'movie'))?.[0]).toEqual(lost);
  });
});

it('tells every question apart, because the kind is read from its last paragraph', () => {
  const all = Object.values(questions).flatMap((texts) => Object.entries(texts));
  expect(new Set(all.map(([, text]) => text)).size).toBe(all.length);
  for (const [wanted, text] of all) {
    expect(asked(`Non trovo “x\n\ny”.\n\n${text}`)?.wanted).toBe(wanted);
  }
  expect(asked('constructor')).toBeUndefined();
});
