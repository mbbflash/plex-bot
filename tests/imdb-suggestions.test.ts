import { bestSuggestion, searchImdbSuggestions } from '../src/infrastructure/imdb-suggestions';

const film = (id: number, l: string, q = 'feature') => ({ id: `tt${1000000 + id}`, l, y: 2000, q });
const signal = AbortSignal.timeout(5_000);
afterEach(() => jest.restoreAllMocks());

it.each([
  ['the closest title', [film(1, 'Dark City'), film(2, 'Dark')], 'dark', 'tt1000002'],
  [
    'a title that contains the search over a similar one',
    [film(1, 'Ghost Hunt'), film(2, 'Shinreigari: Ghost Hound')],
    'Ghost Hound',
    'tt1000002',
  ],
  ['the first result for an alternative title', [film(1, 'Spirited Away')], 'Sen', 'tt1000001'],
  ['only the requested type', [film(1, 'Dark', 'TV series'), film(2, 'Dark')], 'Dark', 'tt1000002'],
])('picks %s', (_case, results, name, id) => {
  expect(bestSuggestion([null, { id: 'nm1' }, ...results], name, 'movie')?.id).toBe(id);
});

it('asks IMDb once, without accents or emoji', async () => {
  const request = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(`imdb$x(${JSON.stringify({ d: [film(1, 'Città')] })})`));
  await expect(searchImdbSuggestions('🎬 Città', 'movie', signal)).resolves.toMatchObject({
    id: 'tt1000001',
    name: 'Città',
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe('https://sg.media-imdb.com/suggests/c/Citta.json');
});

it.each([new Response('', { status: 404 }), new Response('imdb$x({})')])(
  'treats an empty answer as no result',
  async (response) => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(response);
    await expect(searchImdbSuggestions('Dark', 'series', signal)).resolves.toBeUndefined();
  }
);

it('does not call IMDb when no usable character is left', async () => {
  const request = jest.spyOn(globalThis, 'fetch');
  await expect(searchImdbSuggestions('東京', 'movie', signal)).resolves.toBeUndefined();
  expect(request).not.toHaveBeenCalled();
});
