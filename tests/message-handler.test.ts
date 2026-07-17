import type { Message } from 'grammy/types';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import type { TelegramApi } from '../src/bot/types';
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
  const sendMessage = jest.fn().mockResolvedValue({ chat: { id: -100 }, message_id: 99 });
  return {
    api: { sendMessage } as unknown as TelegramApi,
    sendMessage,
  };
};

const buildPlex = (status: 'present' | 'absent' | 'unknown'): jest.Mocked<PlexAvailability> => ({
  find: jest.fn().mockResolvedValue(
    status === 'present'
      ? {
          status,
          entries: [
            { libraryId: '1', libraryTitle: 'Film e Animazione', details: { kind: 'movie' } },
          ],
        }
      : status === 'unknown'
        ? { status, reason: 'network' }
        : { status }
  ),
});

const message = (text: string, extra: Partial<Message> = {}): Message =>
  ({ chat: { id: 10 }, from: { id: 7 }, text, ...extra }) as Message;

describe('message handler', () => {
  it('shows the request menu for /start', async () => {
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      timeFormat,
    });

    await handler(message('/start'));

    expect(sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('Quale tipo di contenuto'),
      expect.objectContaining({ parse_mode: 'MarkdownV2' })
    );
  });

  it('recognizes a command addressed explicitly to the bot', async () => {
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      timeFormat,
    });

    await handler(message('/start@plex_bot'));

    expect(sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('Quale tipo di contenuto'),
      expect.any(Object)
    );
  });

  it('lists an empty request history without touching Telegram globals', async () => {
    const store = buildStore();
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store, logChannel: '-100', timeFormat });

    await handler(message('/richieste'));

    expect(store.getRowsByUser).toHaveBeenCalledWith(7);
    expect(sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('Non hai ancora nessuna richiesta'),
      expect.any(Object)
    );
  });

  it('looks up a title when replying to the movie prompt', async () => {
    const findContent = jest.fn().mockResolvedValue('tt1234567');
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      timeFormat,
      findContent,
    });

    await handler(
      message('Arrival', {
        reply_to_message: { text: 'Ok, qual è il titolo del film?', from: { is_bot: true } },
      } as Partial<Message>)
    );

    expect(findContent).toHaveBeenCalledWith('Arrival', 'movie');
    expect(sendMessage).toHaveBeenNthCalledWith(1, 10, expect.stringContaining('Cerco il titolo'));
    expect(sendMessage).toHaveBeenNthCalledWith(
      2,
      10,
      expect.stringContaining('tt1234567'),
      expect.objectContaining({ reply_markup: expect.any(Object) })
    );
  });
});

describe('message handler Plex availability', () => {
  it('shows Plex details and omits the request keyboard when content is present', async () => {
    const findContent = jest.fn().mockResolvedValue('tt1234567');
    const plex = buildPlex('present');
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      timeFormat,
      findContent,
      plex,
    });
    await handler(
      message('Arrival', {
        reply_to_message: { text: 'Ok, qual è il titolo del film?', from: { is_bot: true } },
      } as Partial<Message>)
    );
    expect(plex.find).toHaveBeenCalledWith('tt1234567', 'movie', { title: 'Arrival' });
    expect(sendMessage).toHaveBeenNthCalledWith(1, 10, expect.stringContaining('Cerco il titolo'));
    expect(sendMessage).toHaveBeenNthCalledWith(2, 10, expect.stringContaining('già disponibile'));
    expect(sendMessage.mock.calls.flat().join(' ')).not.toContain('callback_data');
  });

  it.each(['absent', 'unknown'] as const)('keeps confirmation for Plex %s', async (status) => {
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      timeFormat,
      findContent: jest.fn().mockResolvedValue('tt1234567'),
      plex: buildPlex(status),
    });
    await handler(
      message('Arrival', {
        reply_to_message: { text: 'Ok, qual è il titolo del film?', from: { is_bot: true } },
      } as Partial<Message>)
    );
    expect(sendMessage).toHaveBeenNthCalledWith(
      2,
      10,
      expect.stringContaining('tt1234567'),
      expect.objectContaining({
        reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }),
      })
    );
    if (status === 'unknown') {
      expect(sendMessage).toHaveBeenNthCalledWith(
        2,
        10,
        expect.stringContaining('non riesco a verificare'),
        expect.any(Object)
      );
    }
  });
});

describe('message handler progress history', () => {
  it('keeps the progress message and sends the result as a new message', async () => {
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      timeFormat,
      findContent: jest.fn().mockResolvedValue('tt1234567'),
      plex: buildPlex('absent'),
    });

    await handler(
      message('Arrival', {
        reply_to_message: { text: 'Ok, qual è il titolo del film?', from: { is_bot: true } },
      } as Partial<Message>)
    );

    expect(sendMessage).toHaveBeenNthCalledWith(1, 10, expect.stringContaining('Cerco il titolo'));
    expect(sendMessage).toHaveBeenNthCalledWith(
      2,
      10,
      expect.stringContaining('tt1234567'),
      expect.any(Object)
    );
  });
});
