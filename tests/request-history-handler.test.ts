import type { CallbackQuery } from 'grammy/types';
import { handleRequestHistoryCallback } from '../src/bot/handlers/request-history-handler';
import type { TelegramApi } from '../src/bot/types';
import type { RequestRecord } from '../src/domain/request';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';

const store = (rows: RequestRecord[]): jest.Mocked<RequestStore> => ({
  getRow: jest.fn().mockResolvedValue(false),
  getRowsByUser: jest.fn().mockResolvedValue(rows),
  saveRequest: jest.fn().mockResolvedValue(undefined),
  updateRequest: jest.fn().mockResolvedValue(undefined),
  updateMetadata: jest.fn().mockResolvedValue(undefined),
  addUser: jest.fn().mockResolvedValue(undefined),
  deleteSatisfiedRequest: jest.fn().mockResolvedValue(true),
});

const api = () => {
  const editMessageText = jest.fn().mockResolvedValue(true);
  return { telegram: { editMessageText } as unknown as TelegramApi, editMessageText };
};

const query = (data: string): CallbackQuery =>
  ({
    id: 'history-query',
    from: { id: 7, is_bot: false, first_name: 'Anon' },
    data,
    message: { message_id: 10, date: 1_700_000_000, chat: { id: 10, type: 'private' } },
  }) as CallbackQuery;

const row = (index: number): RequestRecord => ({
  id: `imdb.com/title/tt${String(index).padStart(7, '0')}`,
  madeby: 'another-user',
  users: '7',
  timestamp: `2026-07-${String(index).padStart(2, '0')}T12:00:00.000Z`,
});

describe('request history callback handler', () => {
  it('rereads the store, clamps a removed page and edits the same message', async () => {
    const requestStore = store([row(1)]);
    const { telegram, editMessageText } = api();

    await expect(
      handleRequestHistoryCallback(query('requests:active:1'), {
        api: telegram,
        store: requestStore,
        logChannel: '-100',
      })
    ).resolves.toBe(true);

    expect(requestStore.getRowsByUser).toHaveBeenCalledWith(7);
    expect(editMessageText).toHaveBeenCalledWith(
      10,
      10,
      expect.stringContaining('1. 📨 Nuova'),
      expect.objectContaining({
        link_preview_options: { is_disabled: true },
        reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }),
      })
    );
    const options = editMessageText.mock.calls[0][3];
    expect(
      options.reply_markup.inline_keyboard.flat().map(({ text }: { text: string }) => text)
    ).toContain('1 / 1');
  });

  it('edits the history message into the same start menu for a new request', async () => {
    const requestStore = store([]);
    const { telegram, editMessageText } = api();

    await handleRequestHistoryCallback(query('requests:new'), {
      api: telegram,
      store: requestStore,
      logChannel: '-100',
    });

    expect(editMessageText).toHaveBeenCalledWith(
      10,
      10,
      expect.stringContaining('Quale tipo di contenuto'),
      expect.objectContaining({ parse_mode: 'MarkdownV2' })
    );
    expect(requestStore.getRowsByUser).not.toHaveBeenCalled();
  });

  it('acknowledges noop actions without editing or loading data', async () => {
    const requestStore = store([]);
    const { telegram, editMessageText } = api();

    await expect(
      handleRequestHistoryCallback(query('requests:noop'), {
        api: telegram,
        store: requestStore,
        logChannel: '-100',
      })
    ).resolves.toBe(true);

    expect(editMessageText).not.toHaveBeenCalled();
    expect(requestStore.getRowsByUser).not.toHaveBeenCalled();
  });

  it('treats an unchanged refresh as a successful no-op', async () => {
    const requestStore = store([row(1)]);
    const { telegram, editMessageText } = api();
    editMessageText.mockRejectedValue(new Error('Bad Request: message is not modified'));

    await expect(
      handleRequestHistoryCallback(query('requests:active:0'), {
        api: telegram,
        store: requestStore,
        logChannel: '-100',
      })
    ).resolves.toBe(true);
  });
});
