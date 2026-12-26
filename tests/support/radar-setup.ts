import type { CallbackQuery, Message } from 'grammy/types';
import { handleRadarCallback, handleRadarCommand } from '../../src/bot/handlers/radar-handler';
import { Radar } from '../../src/bot/radar/radar';
import type { TelegramApi } from '../../src/bot/types';
import { localDatabase } from '../../src/infrastructure/local-database';
import { SqlRadar } from '../../src/infrastructure/sql-radar';
import { TmdbRadar } from '../../src/infrastructure/tmdb-radar';

export const ADMIN = '-1001';
type Json = Record<string, unknown>;

/** Una scheda come la manda TMDB. */
export const show = (id: number, values: Json = {}): Json => ({
  id,
  name: `Serie ${id}`,
  first_air_date: '2020-01-01',
  vote_average: 8,
  vote_count: 500,
  popularity: 10,
  type: 'Scripted',
  genres: [{ id: 18 }],
  networks: [{ name: 'Netflix' }],
  external_ids: { imdb_id: `tt${id}` },
  ...values,
});
export const film = (id: number, values: Json = {}): Json => ({
  id,
  title: `Film ${id}`,
  imdb_id: `tt${id}`,
  release_date: '2026-11-01',
  vote_average: 8,
  vote_count: 900,
  'watch/providers': { results: { IT: { flatrate: [{ provider_id: 8 }] } } },
  ...values,
});
export const next = (season: number, episode: number, air_date: string) => ({
  next_episode_to_air: { season_number: season, episode_number: episode, air_date },
});

/** TMDB finto: risponde agli stessi indirizzi e ricorda che cosa gli è stato chiesto. */
export const fakeTmdb = () => {
  const data = {
    shows: [] as Json[],
    films: [] as Json[],
    released: [] as number[],
    trending: [] as number[],
    episodes: {} as Record<string, string>,
    down: false,
    paths: [] as string[],
  };
  const entry = (item: Json) => ({
    ...item,
    genre_ids: (item.genres as { id: number }[] | undefined)?.map(({ id }) => id) ?? [],
  });
  const list = (items: Json[]) => ({ total_pages: 1, results: items.map(entry) });
  const picked = (ids: number[]) =>
    ids.flatMap((id) => data.shows.filter((item) => item.id === id));
  const body = (path: string): unknown => {
    const [name] = path.split('?');
    const [type, id, , season, , episode] = name.split('/');
    if (type === 'find') {
      return { tv_results: picked([Number(id.slice(2))]) };
    }
    if (type === 'discover') {
      return list(picked(data.released));
    }
    if (type === 'trending') {
      return list(id === 'tv' ? picked(data.trending) : data.films);
    }
    if (episode) {
      const air_date = data.episodes[`${id}:${season}:${episode}`];
      return (
        air_date && {
          season_number: Number(season),
          episode_number: Number(episode),
          air_date,
        }
      );
    }
    return (type === 'tv' ? data.shows : data.films).find((item) => item.id === Number(id));
  };
  const fetcher = (async (url: string) => {
    const path = String(url).replace('https://api.themoviedb.org/3/', '');
    data.paths.push(path);
    if (data.down) {
      return new Response('{}', { status: 503 });
    }
    const found = body(path);
    return found ? Response.json(found) : new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
  return { data, fetcher };
};

/** Sabato 26 dicembre 2026, l'esempio approvato; la domenica alle 19 sono le 18 UTC. */
export const SATURDAY = Date.parse('2026-12-26T12:00:00Z');
export const SUNDAY = Date.parse('2026-12-27T18:01:00Z');

export const setup = () => {
  const { data, fetcher } = fakeTmdb();
  const state = {
    now: SUNDAY,
    enabled: true,
    library: { movie: new Set<string>(), series: new Map<string, unknown>() } as
      { movie: Set<string>; series: Map<string, unknown> } | undefined,
    wanted: [] as string[],
  };
  const api = {
    sendMessage: jest.fn(async (..._args: unknown[]) => ({})),
    editMessageReplyMarkup: jest.fn(async (..._args: unknown[]) => ({})),
    answerCallbackQuery: jest.fn(async (..._args: unknown[]) => true),
    getMe: jest.fn(async () => ({ username: 'questo_bot' })),
    getChatMember: jest.fn(async (_chat: unknown, user: number) => ({
      status: user === 1 ? 'administrator' : 'member',
    })),
  };
  const schedule = jest.fn(async () => {});
  const sql = localDatabase();
  const create = () =>
    new Radar(
      {
        store: new SqlRadar(sql),
        catalog: new TmdbRadar('token', fetcher),
        library: () => state.library,
        wanted: async () => state.wanted,
        tmdb: { enabled: async () => state.enabled },
        schedule,
        now: () => state.now,
      },
      api as unknown as TelegramApi,
      ADMIN
    );
  const own = (...ids: number[]) => {
    state.library!.series = new Map(ids.map((id) => [`tt${id}`, []]));
  };
  /** Come le sveglie: un'esecuzione per volta, ognuna in un'istanza nuova. */
  const steps = async (limit = 40) => {
    const calls: number[] = [];
    for (let index = 0; index < limit; index += 1) {
      const before = data.paths.length;
      const wait = await create().run();
      calls.push(data.paths.length - before);
      if (wait === undefined) {
        return calls;
      }
    }
    throw new Error('Never finished');
  };
  const texts = () => api.sendMessage.mock.calls.map(([, text]) => String(text));
  const deps = { api: api as unknown as TelegramApi, logChannel: ADMIN };
  const command = (text: string, { chat = ADMIN, off = false } = {}) =>
    handleRadarCommand(
      {
        text,
        chat: { id: Number(chat), type: 'channel' },
        sender_chat: { id: Number(chat) },
      } as unknown as Message,
      { ...deps, radar: off ? undefined : create() }
    );
  const press = (data_: string, { user = 1, chat = ADMIN } = {}) =>
    handleRadarCallback(
      {
        id: 'q',
        data: data_,
        from: { id: user, is_bot: false, first_name: 'A' },
        message: { message_id: 9, chat: { id: Number(chat), type: 'channel' } },
      } as unknown as CallbackQuery,
      { ...deps, radar: create() }
    );
  return { data, state, api, schedule, sql, create, own, steps, texts, command, press };
};
