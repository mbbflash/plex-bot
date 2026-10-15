import { mockRequestStore } from './mock-request-store';
import type { CallbackQuery } from 'grammy/types';
import { createCallbackQueryHandler } from '../../src/bot/handlers/callback-query-handler';
import type { TelegramApi } from '../../src/bot/types';
import { seasonContext, seasonIntent } from '../../src/domain/season-intent';
import type { RequestStore } from '../../src/infrastructure/sheet-request-store';
import type {
  AvailabilityResult,
  PlexAvailability,
  PlexAvailabilityEntry,
} from '../../src/domain/plex-availability';

// Helper condivisi dai test del flusso stagionale originato da una serie già presente.
export const LOG_CHANNEL = '-100';
export const LOG_MSG_ID = 4321;

export const seasonToken = async (
  store: RequestStore,
  imdbId: string,
  season: number,
  availability: AvailabilityResult
): Promise<string> => {
  const context = seasonContext(10, seasonIntent(imdbId, season, availability));
  await store.saveSeasonContexts!([context]);
  return `sr:${context.token}`;
};

export const selectSeason = async (
  handler: (query: CallbackQuery) => Promise<void>,
  methods: ReturnType<typeof buildApi>['methods'],
  season: number
): Promise<CallbackQuery> => {
  await handler(query(`ss:${IMDB}:${season}`));
  const options = methods.editMessageText.mock.calls.at(-1)?.[3];
  return query(callbackData(options)[0]);
};

export const buildStore = mockRequestStore;

export const buildApi = () => {
  const methods = {
    getChatMember: jest.fn().mockResolvedValue({ status: 'administrator' }),
    answerCallbackQuery: jest.fn().mockResolvedValue(true),
    editMessageReplyMarkup: jest.fn().mockResolvedValue(true),
    editMessageText: jest.fn().mockResolvedValue(true),
    deleteMessage: jest.fn().mockResolvedValue(true),
    sendMessage: jest.fn((chatId: number | string, _text?: string, _options?: unknown) =>
      Promise.resolve(
        chatId === LOG_CHANNEL
          ? { chat: { id: -100 }, message_id: LOG_MSG_ID }
          : { chat: { id: 10 }, message_id: 50 }
      )
    ),
  };
  return { api: methods as unknown as TelegramApi, methods };
};

export const show = (
  libraryId: string,
  seasons: number[],
  latestEpisode = 5
): PlexAvailabilityEntry => ({
  libraryId,
  libraryTitle: 'Serie Tv',
  details: {
    kind: 'series',
    seasons,
    specials: seasons.length === 0 ? 2 : 0,
    seasonProgress: seasons.map((season) => ({
      season,
      episodeCount: latestEpisode,
      episodes: Array.from({ length: latestEpisode }, (_, index) => index + 1),
      latestEpisode: { episode: latestEpisode },
    })),
  },
});

export const plexWith = (...entries: PlexAvailabilityEntry[]): jest.Mocked<PlexAvailability> => ({
  find: jest.fn().mockResolvedValue({ status: 'present', entries }),
});

export const query = (data: string): CallbackQuery =>
  ({
    id: 'query-1',
    from: { id: 7, username: 'alice' },
    data,
    message: { message_id: 10, date: 1_700_000_000, chat: { id: 10, type: 'private' } },
  }) as CallbackQuery;

export const userMessage = (methods: ReturnType<typeof buildApi>['methods'], text: string) =>
  methods.sendMessage.mock.calls.find(
    (call) => call[0] === 10 && typeof call[1] === 'string' && call[1].includes(text)
  ) as unknown[] | undefined;

export const callbackData = (options: unknown): string[] =>
  (
    options as { reply_markup: { inline_keyboard: { callback_data: string }[][] } }
  ).reply_markup.inline_keyboard.flatMap((row) => row.map((button) => button.callback_data));

/** Libreria serie con gli indici esatti degli episodi per stagione (0 = speciali). */
export const library = (libraryId: string, seasons: Record<number, number[]>) => ({
  libraryId,
  libraryTitle: `Serie ${libraryId}`,
  details: {
    kind: 'series' as const,
    seasons: Object.keys(seasons)
      .map(Number)
      .filter((season) => season > 0),
    specials: seasons[0]?.length ?? 0,
    seasonProgress: Object.entries(seasons).map(([season, episodes]) => ({
      season: Number(season),
      episodeCount: episodes.length,
      episodes,
      latestEpisode: episodes.length > 0 ? { episode: Math.max(...episodes) } : undefined,
    })),
  },
});

export const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

export const keyboardOf = (options: unknown) =>
  (options as { reply_markup: { inline_keyboard: { text: string; callback_data: string }[][] } })
    .reply_markup.inline_keyboard;

export const IMDB = 'tt1234567';

export const handlerWith = (plex: PlexAvailability) => {
  const store = buildStore();
  const { api, methods } = buildApi();
  const handler = createCallbackQueryHandler({ api, store, logChannel: LOG_CHANNEL, plex });
  return { handler, store, methods };
};

export const plexResult = (result: AvailabilityResult): jest.Mocked<PlexAvailability> => ({
  find: jest.fn().mockResolvedValue(result),
});

export const labels = (options: unknown): string[] =>
  keyboardOf(options).flatMap((row) => row.map((button) => button.text));

export const logMessage = (methods: ReturnType<typeof buildApi>['methods']) =>
  methods.sendMessage.mock.calls.find((call) => call[0] === LOG_CHANNEL)?.[1] as string | undefined;
