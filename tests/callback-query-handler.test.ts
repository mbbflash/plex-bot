import type { CallbackQuery } from 'grammy/types';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import type { TelegramApi } from '../src/bot/types';
import type { RequestRecord } from '../src/domain/request';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';

const timeFormat = 'DD MMMM YYYY @ HH:mm';

const buildStore = (): jest.Mocked<RequestStore> => ({
  getRow: jest.fn().mockResolvedValue(undefined),
  getRowsByUser: jest.fn().mockResolvedValue([]),
  saveRequest: jest.fn().mockResolvedValue(undefined),
  updateRequest: jest.fn().mockResolvedValue(undefined),
  addUser: jest.fn().mockResolvedValue(undefined),
});

const buildApi = () => {
  const methods = {
    answerCallbackQuery: jest.fn().mockResolvedValue(true),
    deleteMessage: jest.fn().mockResolvedValue(true),
    editMessageText: jest.fn().mockResolvedValue(true),
    sendMessage: jest.fn().mockResolvedValue({ chat: { id: -100 }, message_id: 99 }),
  };
  return { api: methods as unknown as TelegramApi, methods };
};

const query = (extra: Partial<CallbackQuery> = {}): CallbackQuery =>
  ({
    id: 'query-1',
    from: { id: 7, username: 'alice' },
    data: 'tt1234567',
    message: { message_id: 10, date: 1_700_000_000, chat: { id: 10, type: 'private' } },
    ...extra,
  }) as CallbackQuery;

describe('callback query handler', () => {
  it('creates and links a new request', async () => {
    const store = buildStore();
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', timeFormat });

    await handler(query());

    expect(methods.answerCallbackQuery).toHaveBeenCalledWith('query-1');
    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'imdb.com/title/tt1234567',
        madeby: 'alice',
        users: '7',
      })
    );
    expect(store.updateRequest).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'imdb.com/title/tt1234567' }),
      { chat_id: '-100', msg_id: '99' }
    );
  });

  it('applies a final status and notifies every requester', async () => {
    const request: RequestRecord = {
      id: 'imdb.com/title/tt1234567',
      madeby: 'alice',
      users: '7&8',
      timestamp: '01 July 2020 @ 16:07',
    };
    const store = buildStore();
    store.getRow.mockResolvedValue(request);
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', timeFormat });

    await handler(
      query({
        data: 'success',
        message: {
          message_id: 10,
          date: 1_700_000_000,
          chat: { id: -100, type: 'supergroup' },
          text: 'Richiede: imdb.com/title/tt1234567\nStato: 📨 Nuova',
        },
      } as Partial<CallbackQuery>)
    );

    expect(store.updateRequest).toHaveBeenCalledWith(request, { status: 'completata' });
    expect(methods.sendMessage).toHaveBeenCalledTimes(2);
    expect(methods.sendMessage).toHaveBeenCalledWith(7, expect.stringContaining('completata'), {
      parse_mode: 'MarkdownV2',
    });
  });
});
