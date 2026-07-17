import type { CallbackQuery } from 'grammy/types';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import type { TelegramApi } from '../src/bot/types';
import type { RequestRecord } from '../src/domain/request';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';
import type { PlexAvailability } from '../src/domain/plex-availability';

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
    editMessageReplyMarkup: jest.fn().mockResolvedValue(true),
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

const plexResult = (status: 'present' | 'absent' | 'unknown'): jest.Mocked<PlexAvailability> => ({
  find: jest.fn().mockResolvedValue(
    status === 'present'
      ? {
          status,
          entries: [{ libraryId: '1', libraryTitle: 'Film', details: { kind: 'movie' } }],
        }
      : status === 'unknown'
        ? { status, reason: 'network' }
        : { status }
  ),
});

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

describe('callback query handler Plex availability', () => {
  it('checks normally and does not read or write the store when content is present', async () => {
    const store = buildStore();
    const plex = plexResult('present');
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: '-100',
      timeFormat,
      plex,
    });
    await handler(query({ data: 'movie:tt1234567' }));
    expect(plex.find).toHaveBeenCalledWith('tt1234567', 'movie');
    expect(store.getRow).not.toHaveBeenCalled();
    expect(store.saveRequest).not.toHaveBeenCalled();
    expect(store.updateRequest).not.toHaveBeenCalled();
    expect(methods.editMessageReplyMarkup).toHaveBeenCalledWith(10, 10, expect.any(Object));
    expect(methods.sendMessage).toHaveBeenCalledWith(10, expect.stringContaining('Sto inoltrando'));
    expect(methods.sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('già disponibile')
    );
  });

  it.each(['absent', 'unknown'] as const)(
    'continues to RequestStore when Plex is %s',
    async (status) => {
      const store = buildStore();
      const { api, methods } = buildApi();
      const handler = createCallbackQueryHandler({
        api,
        store,
        logChannel: '-100',
        timeFormat,
        plex: plexResult(status),
      });
      await handler(query({ data: 'movie:tt1234567' }));
      expect(store.getRow).toHaveBeenCalled();
      expect(store.saveRequest).toHaveBeenCalled();
      expect(methods.sendMessage).toHaveBeenCalledWith(
        10,
        status === 'unknown'
          ? expect.stringContaining('Non ho potuto verificare')
          : expect.not.stringContaining('Non ho potuto verificare')
      );
    }
  );
});

describe('callback query handler progress and routing', () => {
  it('keeps the confirmation and progress messages in history', async () => {
    const store = buildStore();
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: '-100',
      timeFormat,
      plex: plexResult('unknown'),
    });

    await handler(query({ data: 'movie:tt1234567' }));

    expect(methods.editMessageReplyMarkup).toHaveBeenCalledWith(10, 10, expect.any(Object));
    expect(methods.sendMessage).toHaveBeenCalledWith(10, expect.stringContaining('Sto inoltrando'));
    expect(methods.sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('Non ho potuto verificare')
    );
  });

  it.each(['retry movie', 'success'])(
    'does not query Plex for excluded callback %s',
    async (data) => {
      const plex = plexResult('present');
      const store = buildStore();
      const { api } = buildApi();
      const handler = createCallbackQueryHandler({
        api,
        store,
        logChannel: '-100',
        timeFormat,
        plex,
      });
      const extra =
        data === 'success'
          ? {
              data,
              message: {
                message_id: 10,
                date: 1_700_000_000,
                chat: { id: -100, type: 'supergroup' },
                text: 'no IMDb link',
              },
            }
          : { data };
      await handler(query(extra as Partial<CallbackQuery>));
      expect(plex.find).not.toHaveBeenCalled();
    }
  );
});
