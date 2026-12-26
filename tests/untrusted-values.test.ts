import { extractImdbId } from '../src/domain/imdb-identity';
import { weekMessage } from '../src/domain/radar-text';
import { seasonState } from '../src/domain/series-overview';
import { singleLine } from '../src/domain/user-text';
import { ImdbAdapter } from '../src/infrastructure/imdb';
import { TmdbTitles } from '../src/infrastructure/tmdb-titles';
import { library } from './support/present-series';

it('accepts only IMDb numbers that can exist', () => {
  expect(extractImdbId('imdb.com/title/tt12345678')).toBe('tt12345678');
  expect(extractImdbId(`tt${'1'.repeat(40)}`)).toBeUndefined();
});

it('looks for the whole IMDb number and remembers for a while that it is missing', async () => {
  const client = jest.fn(async () => undefined);
  const adapter = new ImdbAdapter(client as never);
  await expect(adapter.find('tt123456789', 'movie')).resolves.toEqual({ status: 'unavailable' });
  await adapter.find('tt12345678', 'movie');
  await adapter.find('tt12345678', 'movie');
  expect(client).toHaveBeenCalledTimes(1);
});

it('does not take a blank name for a name', () => {
  expect(singleLine('\u3164\u2800\u115f', 64)).toBe('');
  expect(singleLine('Anna \u3164 Rossi ❤️', 64)).toBe('Anna Rossi ❤️');
});

it('leaves out an episode numbered zero', () => {
  const state = seasonState({ status: 'present', entries: [library('tv', { 1: [0, 1, 3] })] }, 1);
  expect(state).toMatchObject({ episodes: [1, 3], missing: [2], latest: 3 });
});

it('refuses a title whose two numbers do not match', async () => {
  const fetcher = jest.fn(async () =>
    Response.json({ id: 5, title: 'Vero', external_ids: { imdb_id: 'tt0000002' } })
  );
  const titles = new TmdbTitles('x', fetcher as never);
  const ref = { type: 'movie' as const, tmdb: 5 };
  await expect(titles.details({ ...ref, imdb: 'tt0000001' })).resolves.toBeUndefined();
  await expect(titles.details({ ...ref, imdb: 'tt0000002' })).resolves.toMatchObject({
    title: 'Vero',
  });
});

it('keeps the weekly list within one message', () => {
  const item = {
    series: { tmdb: 1, title: 'T'.repeat(80), vote: 8, network: 'N'.repeat(30), major: true },
    episode: { date: '2026-12-28', season: 1, episode: 1 },
    wanted: false,
  };
  const many = Array.from({ length: 60 }, () => item) as never;
  const news = { from: '2026-12-28', to: '2027-01-03', mine: many, fresh: many } as never;
  const empty = { seasons: [], episodes: [], soon: [] };
  const { text } = weekMessage(Object.assign({}, news, empty));
  expect(text.length).toBeGreaterThan(3_000);
  expect(text.length).toBeLessThan(4_096);
});
