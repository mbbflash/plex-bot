import type { CallbackQuery } from 'grammy/types';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import type { TelegramApi } from '../src/bot/types';
import type { PlexAvailability } from '../src/domain/plex-availability';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';

const LOG_CHANNEL = '-100';

const setup = () => {
  const api = {
    answerCallbackQuery: jest.fn().mockResolvedValue(true),
    sendMessage: jest.fn().mockResolvedValue({ chat: { id: 1 }, message_id: 1 }),
    editMessageText: jest.fn().mockResolvedValue(true),
    editMessageReplyMarkup: jest.fn().mockResolvedValue(true),
  };
  const store: jest.Mocked<RequestStore> = {
    getRow: jest.fn().mockResolvedValue({
      id: 'imdb.com/title/tt0903747',
      madeby: 'alice',
      users: '7',
      timestamp: '2026-07-18T12:00:00.000Z',
    }),
    getRowsByUser: jest.fn().mockResolvedValue([]),
    saveRequest: jest.fn().mockResolvedValue(undefined),
    updateRequest: jest.fn().mockResolvedValue(undefined),
    updateMetadata: jest.fn().mockResolvedValue(undefined),
    addUser: jest.fn().mockResolvedValue(undefined),
  };
  const plex: jest.Mocked<PlexAvailability> = {
    find: jest.fn().mockResolvedValue({ status: 'absent' }),
  };
  const handler = createCallbackQueryHandler({
    api: api as unknown as TelegramApi,
    store,
    logChannel: LOG_CHANNEL,
    plex,
  });
  return { api, store, plex, handler };
};

const query = (chatId: number, data: string): CallbackQuery =>
  ({
    id: 'query',
    from: { id: 7, is_bot: false, first_name: 'Anon', username: 'anon' },
    data,
    message: {
      message_id: 5,
      date: 1_700_000_000,
      chat: { id: chatId, type: chatId < 0 ? 'channel' : 'private' },
      text: 'Creatore: @alice\nRichiede: https://www.imdb.com/it/title/tt0903747/\nStato: 📨 Nuova',
    },
  }) as CallbackQuery;

it('treats log-channel callbacks only as admin actions', async () => {
  const { api, store, plex, handler } = setup();

  await handler(query(Number(LOG_CHANNEL), 'movie:tt0903747'));

  expect(api.answerCallbackQuery).toHaveBeenCalledWith('query');
  expect(plex.find).not.toHaveBeenCalled();
  expect(store.saveRequest).not.toHaveBeenCalled();
  expect(store.updateRequest).not.toHaveBeenCalled();
  expect(api.sendMessage).not.toHaveBeenCalled();
  expect(api.editMessageText).not.toHaveBeenCalled();
});

it('answers and ignores callbacks that no flow recognizes', async () => {
  const { api, store, plex, handler } = setup();

  await handler(query(42, 'something-else'));

  expect(api.answerCallbackQuery).toHaveBeenCalledWith('query');
  expect(plex.find).not.toHaveBeenCalled();
  expect(store.getRow).not.toHaveBeenCalled();
  expect(api.sendMessage).not.toHaveBeenCalled();
  expect(api.editMessageText).not.toHaveBeenCalled();
  expect(api.editMessageReplyMarkup).not.toHaveBeenCalled();
});
