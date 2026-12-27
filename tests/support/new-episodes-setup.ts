import type { CallbackQuery } from 'grammy/types';
import { handleNewEpisodesCallback } from '../../src/bot/handlers/new-episodes-handler';
import { NewEpisodes } from '../../src/bot/new-episodes';
import type { HandlerDependencies } from '../../src/bot/types';
import { localDatabase } from '../../src/infrastructure/local-database';
import type { PlexClient } from '../../src/infrastructure/plex-client';
import { PlexClientError } from '../../src/infrastructure/plex-client-error';
import { readEpisodes, readShows } from '../../src/infrastructure/plex-shows';
import type { PlexMetadata } from '../../src/infrastructure/plex-types';
import { SqlNewEpisodes } from '../../src/infrastructure/sql-new-episodes';
import { TmdbRadar } from '../../src/infrastructure/tmdb-radar';
import { ADMIN, fakeTmdb, SUNDAY } from './radar-setup';

/** Una scheda come la manda TMDB. */
export const tmdbShow = (
  id: number,
  seasons: number[],
  last: [number, number],
  status = 'Returning Series'
) => ({
  id,
  status,
  seasons: [{ season_number: 0, episode_count: 99 }].concat(
    seasons.map((episode_count, index) => ({ season_number: index + 1, episode_count }))
  ),
  last_episode_to_air: {
    season_number: last[0],
    episode_number: last[1],
    air_date: '2026-12-22',
  },
});

/** Gli episodi di una stagione, dal primo; la 0 raccoglie gli speciali. */
export const season = (parentIndex: number, count: number): PlexMetadata[] =>
  Array.from({ length: count }, (_, index) => ({ parentIndex, index: index + 1 }));

/** Plex finto con una libreria di serie; `down` lo spegne. */
const fakePlex = () => {
  const state = { down: false };
  const items: PlexMetadata[] = [];
  const episodes: Record<string, PlexMetadata[]> = {};
  const client = {
    verifyServer: async () => {
      if (state.down) {
        throw new PlexClientError('network', true);
      }
    },
    validateSections: async () => new Map(),
    sectionItems: async () => items,
    episodes: async (key: string) => {
      if (!episodes[key]) {
        throw new PlexClientError('http');
      }
      return episodes[key];
    },
  } as unknown as PlexClient;
  const add = (
    id: number,
    counts: number[],
    Guid = [{ id: `imdb://tt${id}` }, { id: `tmdb://${id}` }]
  ) => {
    items.push({ ratingKey: `k${id}`, title: `Serie ${id}`, Guid });
    episodes[`k${id}`] = counts.flatMap((count, index) => season(index, count));
  };
  return { client, add, items, episodes, state };
};

const channel = () => {
  const api = {
    sendMessage: jest.fn(async (..._args: unknown[]) => ({ message_id: 50 })),
    editMessageText: jest.fn(async (..._args: unknown[]) => ({})),
    answerCallbackQuery: jest.fn(async (..._args: unknown[]) => true),
    getMe: jest.fn(async () => ({ username: 'questo_bot' })),
    getChatMember: jest.fn(async (_chat: unknown, user: number) => ({
      status: user === 1 ? 'administrator' : 'member',
    })),
  };
  const edited = () => api.editMessageText.mock.calls.at(-1);
  const shown = () => String(edited()?.[2]);
  const buttons = () => {
    const options = edited()?.[3] as
      { reply_markup: { inline_keyboard: { text: string }[][] } } | undefined;
    return options?.reply_markup.inline_keyboard.flat().map(({ text }) => text);
  };
  return { api, shown, buttons };
};

export const setup = () => {
  const { data, fetcher } = fakeTmdb();
  const { client, state: plex, ...library } = fakePlex();
  const { api, ...screen } = channel();
  const state = { enabled: true, now: SUNDAY };
  const schedule = jest.fn(async () => {});
  const store = new SqlNewEpisodes(localDatabase());
  const newEpisodes = new NewEpisodes(
    {
      store,
      schedule,
      tmdb: { enabled: async () => state.enabled },
      catalog: new TmdbRadar('x', fetcher),
      shows: () => readShows(client, { showLibraryIds: ['1'] }),
      episodes: (keys) => readEpisodes(client, keys),
      now: () => state.now,
    },
    api as never,
    ADMIN
  );
  const deps = { api, logChannel: ADMIN, newEpisodes, store: {} } as unknown as HandlerDependencies;
  const press = async (action: string, { message = 50, user = 1, chat = ADMIN } = {}) => {
    const handled = await handleNewEpisodesCallback(
      {
        id: 'q',
        from: { id: user, is_bot: false },
        data: `ne:${action}`,
        message: { message_id: message, chat: { id: Number(chat), type: 'channel' } },
      } as unknown as CallbackQuery,
      deps
    );
    expect(handled).toBe(true);
    const last = api.answerCallbackQuery.mock.calls.at(-1)?.[1] as { text?: string } | undefined;
    return last?.text;
  };
  const steps = async () => {
    let wait = await newEpisodes.run();
    while (wait !== undefined) {
      state.now += wait;
      wait = await newEpisodes.run();
    }
  };
  return {
    ...library,
    ...screen,
    api,
    data,
    deps,
    newEpisodes,
    plex,
    press,
    schedule,
    state,
    steps,
    store,
  };
};
