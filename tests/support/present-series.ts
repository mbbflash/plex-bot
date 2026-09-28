import type { CallbackQuery } from 'grammy/types';
import type { TelegramApi } from '../../src/bot/types';
import type { PlexAvailability, PlexAvailabilityEntry } from '../../src/domain/plex-availability';
import type { RequestStore } from '../../src/infrastructure/sheet-request-store';

// Helper condivisi dai test del flusso stagionale originato da una serie già presente.
export const LOG_CHANNEL = '-100';
export const LOG_MSG_ID = 4321;

export const buildStore = (): jest.Mocked<RequestStore> => ({
  getRow: jest.fn().mockResolvedValue(undefined),
  getRowsByUser: jest.fn().mockResolvedValue([]),
  saveRequest: jest.fn().mockResolvedValue(undefined),
  updateRequest: jest.fn().mockResolvedValue(undefined),
  updateMetadata: jest.fn().mockResolvedValue(undefined),
  addUser: jest.fn().mockResolvedValue(undefined),
  deleteSatisfiedRequest: jest.fn().mockResolvedValue(true),
});

export const buildApi = () => {
  const methods = {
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
