import type { CallbackQuery, Message } from 'grammy/types';
import {
  handleStatisticsCallback,
  handleStatisticsCommand,
} from '../../src/bot/handlers/statistics-handler';
import { Statistics } from '../../src/bot/statistics/statistics';
import type { TelegramApi } from '../../src/bot/types';
import { localDatabase } from '../../src/infrastructure/local-database';
import { PlexClient } from '../../src/infrastructure/plex-client';
import type { PlexMetadata } from '../../src/infrastructure/plex-types';
import { PlexViewing } from '../../src/infrastructure/plex-viewing';
import { SqlViewing } from '../../src/infrastructure/sql-viewing';

export const ADMIN = '-1001';
/** Un sabato, le 22:30 in Italia. */
export const SATURDAY = Date.parse('2026-12-05T21:30:00Z');
export const NOW = Date.parse('2026-12-10T03:00:00Z');
export const DAY = 86_400_000;
const seconds = (time: number) => Math.floor(time / 1_000);

export const filmPlay = (title: string, accountID: number, at = SATURDAY, more = {}) => ({
  type: 'movie',
  title,
  ratingKey: title,
  originallyAvailableAt: '2020-01-01',
  librarySectionID: '1',
  accountID,
  viewedAt: seconds(at),
  ...more,
});
export const episodePlay = (show: string, index: number, accountID: number, at = SATURDAY) => ({
  type: 'episode',
  title: `Episodio ${index}`,
  grandparentTitle: show,
  parentIndex: 1,
  index,
  librarySectionID: '2',
  accountID,
  viewedAt: seconds(at),
});
export const film = (title: string, more = {}) => ({
  ratingKey: title,
  title,
  originallyAvailableAt: '2020-01-01',
  addedAt: seconds(NOW - 400 * DAY),
  duration: 120 * 60_000,
  Media: [{ Part: [{ size: 5e9 }] }],
  ...more,
});
export const show = (title: string, leafCount: number, more = {}) => ({
  ratingKey: title,
  title,
  addedAt: seconds(NOW - 400 * DAY),
  duration: 30 * 60_000,
  leafCount,
  ...more,
});

const fakePlex = () => {
  const plex = {
    history: [] as Partial<PlexMetadata>[],
    films: [] as object[],
    shows: [] as object[],
    accounts: [
      { id: 0, name: '' },
      { id: 1, name: 'Persona A' },
      { id: 2, name: 'Persona B' },
      { id: 3, name: 'Persona C' },
    ],
    sessions: [] as object[],
    off: false,
    ignoreFilter: false,
    pageSize: 1_000,
  };
  const paths: string[] = [];
  const fetcher = jest.fn(async (input: string | URL | Request) => {
    const { pathname, searchParams: query } = new URL(String(input));
    paths.push(pathname);
    if (plex.off) {
      return new Response('', { status: 500 });
    }
    const start = Number(query.get('X-Plex-Container-Start') ?? 0);
    const list = (rows: object[]) => ({
      totalSize: rows.length,
      Metadata: rows.slice(start, start + plex.pageSize),
    });
    const history = () => {
      const sign = query.get('sort') === 'viewedAt:desc' ? -1 : 1;
      return list(
        plex.history
          .filter(
            ({ viewedAt }) => plex.ignoreFilter || (viewedAt ?? 0) >= Number(query.get('viewedAt>'))
          )
          .toSorted((a, b) => sign * ((a.viewedAt ?? 0) - (b.viewedAt ?? 0)))
      );
    };
    const answers: Record<string, () => object> = {
      '/': () => ({ machineIdentifier: 'server' }),
      '/library/sections': () => ({
        Directory: [
          { key: '1', type: 'movie' },
          { key: '2', type: 'show' },
        ],
      }),
      '/library/sections/1/all': () => list(plex.films),
      '/library/sections/2/all': () => list(plex.shows),
      '/status/sessions/history/all': history,
      '/status/sessions': () => ({ Metadata: plex.sessions }),
      '/accounts': () => ({ Account: plex.accounts }),
    };
    return Response.json({ MediaContainer: answers[pathname]() });
  });
  const config = {
    machineId: 'server',
    token: 'secret',
    discoveryToken: 'secret',
    allowRelay: false,
    movieLibraryIds: ['1'],
    showLibraryIds: ['2'],
  };
  const client = new PlexClient(config, fetcher as unknown as typeof fetch, {
    resolver: {
      resolve: async () => ({ baseUrl: 'https://plex.test' }) as never,
      invalidate: () => {},
    },
  });
  return { plex, paths, source: new PlexViewing(client, config) };
};

const fakeTelegram = () => ({
  sendMessage: jest.fn(async (..._args: unknown[]) => ({})),
  sendDocument: jest.fn(async (..._args: unknown[]) => ({})),
  editMessageText: jest.fn(async (..._args: unknown[]) => ({})),
  answerCallbackQuery: jest.fn(async (..._args: unknown[]) => true),
  getMe: async () => ({ username: 'plex_bot' }),
  getChatMember: async (_chat: unknown, user: number) => ({
    status: user === 1 ? 'administrator' : 'member',
  }),
});

/** Il bot vero davanti a un Plex e a un Telegram finti. */
export const setup = () => {
  let now = NOW;
  const { plex, paths, source } = fakePlex();
  const sql = localDatabase();
  const store = new SqlViewing(sql);
  const api = fakeTelegram();
  const requested = new Set<string>();
  const schedule = jest.fn(async () => {});
  const statistics = new Statistics(
    {
      store,
      source,
      requested: async () => requested,
      schedule,
      now: () => now,
    },
    api as unknown as TelegramApi,
    ADMIN
  );
  const deps = { api: api as unknown as TelegramApi, logChannel: ADMIN, statistics };
  return {
    plex,
    paths,
    sql,
    store,
    api,
    requested,
    schedule,
    statistics,
    at: (time: number) => {
      now = time;
    },
    command: (text: string, chat = ADMIN) =>
      handleStatisticsCommand(
        {
          text,
          chat: { id: Number(chat), type: 'channel' },
          sender_chat: { id: Number(chat) },
        } as unknown as Message,
        deps
      ),
    /** Preme un pulsante e restituisce il testo della schermata che si apre. */
    press: async (data: string, { user = 1, chat = ADMIN } = {}) => {
      api.editMessageText.mockClear();
      const handled = await handleStatisticsCallback(
        {
          id: 'q',
          data,
          from: { id: user, is_bot: false, first_name: 'A' },
          message: { message_id: 9, chat: { id: Number(chat), type: 'channel' } },
        } as unknown as CallbackQuery,
        deps
      );
      return { handled, text: api.editMessageText.mock.calls[0]?.[2] as string | undefined };
    },
  };
};
