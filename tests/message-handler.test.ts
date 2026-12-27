/* eslint-disable max-lines, max-lines-per-function -- This suite exercises the complete message routing table. */
import type { Message } from 'grammy/types';
import { setServerName } from '../src/bot/server-name';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import type { TelegramApi } from '../src/bot/types';
import type { RequestStore } from '../src/infrastructure/request-store';
import type { PlexServerStatus, PlexServerStatusResult } from '../src/domain/plex-server-status';

const buildStore = (): jest.Mocked<RequestStore> => ({
  getRow: jest.fn().mockResolvedValue(undefined),
  getRowsByUser: jest.fn().mockResolvedValue([]),
  saveRequest: jest.fn().mockResolvedValue(undefined),
  updateRequest: jest.fn().mockResolvedValue(undefined),
  addUser: jest.fn().mockResolvedValue(undefined),
});

const buildApi = () => {
  const sendMessage = jest.fn().mockResolvedValue({ chat: { id: -100 }, message_id: 99 });
  const editMessageText = jest.fn().mockResolvedValue(undefined);
  return {
    api: {
      sendMessage,
      editMessageText,
      getChatMember: jest.fn().mockResolvedValue({ status: 'administrator' }),
    } as unknown as TelegramApi,
    sendMessage,
    editMessageText,
  };
};

const buildPlexStatus = (result: PlexServerStatusResult): jest.Mocked<PlexServerStatus> => ({
  check: jest.fn().mockResolvedValue(result),
});

const message = (text: string, extra: Partial<Message> = {}): Message =>
  ({ chat: { id: 10 }, from: { id: 7 }, text, ...extra }) as Message;

describe('message handler server status', () => {
  it('names the configured server', async () => {
    setServerName(' Cinema ');
    try {
      const { api, sendMessage } = buildApi();
      const plexStatus = buildPlexStatus('up');
      const handler = createMessageHandler({
        api,
        store: buildStore(),
        logChannel: '-100',
        plexStatus,
      });
      await handler(message('/matflixstatus'));
      expect(sendMessage).toHaveBeenCalledWith(10, '🟢 Cinema è online e raggiungibile.');
    } finally {
      setServerName();
    }
  });

  it.each([
    ['up', '🟢 Plex è online e raggiungibile.'],
    ['unreachable', '🔴 Plex non è raggiungibile in questo momento.'],
    ['unknown', '🟠 Non riesco a verificare lo stato di Plex in questo momento.'],
  ] as const)('sends one safe message for %s', async (result, expected) => {
    const { api, sendMessage, editMessageText } = buildApi();
    const plexStatus = buildPlexStatus(result);
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      plexStatus,
    });

    await handler(message('/matflixstatus'));

    expect(plexStatus.check).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(10, expected);
    expect(editMessageText).not.toHaveBeenCalled();
  });

  it.each([
    ['up', '🟢 Plex è online e raggiungibile.'],
    ['unreachable', '🔴 Plex non è raggiungibile in questo momento.'],
    ['unknown', '🟠 Non riesco a verificare lo stato di Plex in questo momento.'],
  ] as const)('updates one progress message when %s is slow', async (result, expected) => {
    jest.useFakeTimers();
    try {
      let finish: ((value: PlexServerStatusResult) => void) | undefined;
      const plexStatus: PlexServerStatus = {
        check: jest.fn(
          () =>
            new Promise<PlexServerStatusResult>((resolve) => {
              finish = resolve;
            })
        ),
      };
      const { api, sendMessage, editMessageText } = buildApi();
      const handler = createMessageHandler({
        api,
        store: buildStore(),
        logChannel: '-100',
        plexStatus,
      });

      const pending = handler(message('/matflixstatus'));
      await jest.advanceTimersByTimeAsync(1_499);
      expect(sendMessage).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      expect(sendMessage).toHaveBeenCalledWith(10, '⏳ Sto verificando la connessione a Plex…');
      finish?.(result);
      await pending;

      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(editMessageText).toHaveBeenCalledWith(10, 99, expected);
      expect(JSON.stringify([sendMessage.mock.calls, editMessageText.mock.calls])).not.toMatch(
        /token|https?:|machine|32400|hostname|endpoint|duration/i
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps concurrent slow commands isolated per chat', async () => {
    jest.useFakeTimers();
    try {
      let finish: ((value: PlexServerStatusResult) => void) | undefined;
      const shared = new Promise<PlexServerStatusResult>((resolve) => {
        finish = resolve;
      });
      const plexStatus: PlexServerStatus = { check: jest.fn(() => shared) };
      const { api, sendMessage, editMessageText } = buildApi();
      sendMessage
        .mockResolvedValueOnce({ chat: { id: 10 }, message_id: 101 })
        .mockResolvedValueOnce({ chat: { id: 11 }, message_id: 202 });
      const handler = createMessageHandler({
        api,
        store: buildStore(),
        logChannel: '-100',
        plexStatus,
      });

      const first = handler(message('/matflixstatus'));
      const second = handler(message('/matflixstatus', { chat: { id: 11 } } as Partial<Message>));
      await jest.advanceTimersByTimeAsync(1_500);
      finish?.('up');
      await Promise.all([first, second]);

      expect(sendMessage).toHaveBeenCalledTimes(2);
      expect(editMessageText).toHaveBeenCalledWith(10, 101, '🟢 Plex è online e raggiungibile.');
      expect(editMessageText).toHaveBeenCalledWith(11, 202, '🟢 Plex è online e raggiungibile.');
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(['/matflixstatus@plex_bot', '/MatflixStatus'])(
    'recognizes %s for every user',
    async (command) => {
      const { api, sendMessage } = buildApi();
      const plexStatus = buildPlexStatus('up');
      const handler = createMessageHandler({
        api,
        store: buildStore(),
        logChannel: '-100',
        plexStatus,
      });

      await handler(message(command, { from: { id: 999 } } as Partial<Message>));

      expect(plexStatus.check).toHaveBeenCalledTimes(1);
      expect(sendMessage).toHaveBeenCalledTimes(1);
    }
  );

  it('returns unknown without a configured Plex integration', async () => {
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100' });

    await handler(message('/matflixstatus'));

    expect(sendMessage).toHaveBeenCalledWith(
      10,
      '🟠 Non riesco a verificare lo stato di Plex in questo momento.'
    );
  });
});
