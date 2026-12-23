import type { CallbackQuery } from 'grammy/types';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import type { TelegramApi } from '../src/bot/types';
import type { PlexAvailability } from '../src/domain/plex-availability';
import type { RequestRecord } from '../src/domain/request';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';

const store = (): jest.Mocked<RequestStore> => ({
  getRow: jest.fn().mockResolvedValue(false),
  getRowsByUser: jest.fn().mockResolvedValue([]),
  saveRequest: jest.fn().mockResolvedValue(undefined),
  updateRequest: jest.fn().mockResolvedValue(undefined),
  updateMetadata: jest.fn().mockResolvedValue(undefined),
  addUser: jest.fn().mockResolvedValue(undefined),
});

const api = () => {
  const methods = {
    answerCallbackQuery: jest.fn().mockResolvedValue(true),
    deleteMessage: jest.fn().mockResolvedValue(true),
    editMessageText: jest.fn().mockResolvedValue(true),
    getChatMember: jest.fn().mockResolvedValue({ status: 'administrator' }),
    sendMessage: jest.fn().mockResolvedValue({ chat: { id: -100 }, message_id: 99 }),
  };
  return { telegram: methods as unknown as TelegramApi, methods };
};

const query = (extra: Partial<CallbackQuery>): CallbackQuery =>
  ({
    id: 'query-1',
    from: { id: 7, is_bot: false, first_name: 'Anon' },
    data: 'movie:tt1234567',
    message: { message_id: 10, date: 1_700_000_000, chat: { id: 10, type: 'private' } },
    ...extra,
  }) as CallbackQuery;

describe('callback query username scope', () => {
  it('blocks only request confirmation when the requester has no username', async () => {
    const requestStore = store();
    const plex: jest.Mocked<PlexAvailability> = { find: jest.fn() };
    const { telegram, methods } = api();
    const handler = createCallbackQueryHandler({
      api: telegram,
      store: requestStore,
      logChannel: '-100',
      plex,
    });

    await handler(query({}));

    expect(methods.sendMessage).toHaveBeenCalledWith(
      7,
      expect.stringContaining('non hai ancora impostato il tuo username'),
      { parse_mode: 'MarkdownV2' }
    );
    expect(methods.deleteMessage).not.toHaveBeenCalled();
    expect(plex.find).not.toHaveBeenCalled();
    expect(requestStore.getRow).not.toHaveBeenCalled();
  });

  it('allows retry and request-history navigation without a username', async () => {
    const requestStore = store();
    const { telegram, methods } = api();
    const handler = createCallbackQueryHandler({
      api: telegram,
      store: requestStore,
      logChannel: '-100',
    });

    await handler(query({ data: 'retry movie' }));
    await handler(query({ data: 'requests:active:0' }));

    expect(requestStore.getRowsByUser).toHaveBeenCalledWith(7);
    expect(methods.editMessageText).toHaveBeenCalledWith(
      10,
      10,
      expect.stringContaining('Non hai ancora nessuna richiesta'),
      expect.objectContaining({ link_preview_options: { is_disabled: true } })
    );
    expect(methods.sendMessage.mock.calls.flat().join(' ')).not.toContain(
      'impostato il tuo username'
    );
  });

  it('allows an admin status action without a username', async () => {
    const request: RequestRecord = {
      chat_id: '-100',
      msg_id: '10',
      id: 'imdb.com/title/tt1234567',
      madeby: 'alice',
      users: '7',
      timestamp: '2020-07-01T14:07:45.000Z',
    };
    const requestStore = store();
    requestStore.getRow.mockResolvedValue(request);
    const { telegram, methods } = api();
    const handler = createCallbackQueryHandler({
      api: telegram,
      store: requestStore,
      logChannel: '-100',
    });

    await handler(
      query({
        from: { id: 99, is_bot: false, first_name: 'Admin' },
        data: 'success',
        message: {
          message_id: 10,
          date: 1_700_000_000,
          chat: { id: -100, type: 'supergroup' },
          text: 'Richiede: https://www.imdb.com/it/title/tt1234567/\nStato: 📨 Nuova',
        },
      } as Partial<CallbackQuery>)
    );

    expect(requestStore.updateRequest).toHaveBeenCalledWith(
      request,
      expect.objectContaining({ status: 'completata' })
    );
    expect(methods.sendMessage.mock.calls.flat().join(' ')).not.toContain(
      'impostato il tuo username'
    );
  });
});
