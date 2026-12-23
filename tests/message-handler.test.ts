/* eslint-disable max-lines, max-lines-per-function -- This suite exercises the complete message routing table. */
import type { Message } from 'grammy/types';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import type { TelegramApi } from '../src/bot/types';
import type { RequestStore } from '../src/infrastructure/sheet-request-store';
import type { PlexAvailability } from '../src/domain/plex-availability';
import type { PlexServerStatus, PlexServerStatusResult } from '../src/domain/plex-server-status';

const buildStore = (): jest.Mocked<RequestStore> => ({
  saveSeasonContexts: jest.fn().mockResolvedValue(undefined),
  getRow: jest.fn().mockResolvedValue(undefined),
  getRowsByUser: jest.fn().mockResolvedValue([]),
  saveRequest: jest.fn().mockResolvedValue(undefined),
  updateRequest: jest.fn().mockResolvedValue(undefined),
  updateMetadata: jest.fn().mockResolvedValue(undefined),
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

const seriesPlex = (latestEpisode = 8): jest.Mocked<PlexAvailability> => ({
  find: jest.fn().mockResolvedValue({
    status: 'present',
    entries: [
      {
        libraryId: '1',
        libraryTitle: 'Serie TV',
        details: {
          kind: 'series',
          seasons: [3],
          specials: 0,
          seasonProgress: [
            {
              season: 3,
              episodeCount: latestEpisode,
              episodes: Array.from({ length: latestEpisode }, (_, index) => index + 1),
              latestEpisode: { episode: latestEpisode },
            },
          ],
          latestEpisode: { season: 3, episode: latestEpisode },
        },
      },
    ],
  }),
});

const buildPlexStatus = (result: PlexServerStatusResult): jest.Mocked<PlexServerStatus> => ({
  check: jest.fn().mockResolvedValue(result),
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
    const handler = createMessageHandler({ api, store, logChannel: '-100' });

    await handler(message('/richieste'));

    expect(store.getRowsByUser).toHaveBeenCalledWith(7);
    expect(sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('Non hai ancora nessuna richiesta'),
      expect.any(Object)
    );
  });

  it('lists a request joined by the user even when it was created by someone else', async () => {
    const store = buildStore();
    store.getRowsByUser.mockResolvedValue([
      {
        id: 'imdb.com/title/tt0133093',
        madeby: 'bob',
        users: '8&7',
        timestamp: '2026-07-17T12:00:00.000Z',
        status: 'attesa',
      },
    ]);
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store, logChannel: '-100' });

    await handler(message('/richieste'));

    expect(sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('https://www.imdb.com/it/title/tt0133093/'),
      expect.objectContaining({ link_preview_options: { is_disabled: true } })
    );
  });

  it('looks up a title when replying to the movie prompt', async () => {
    const findContent = jest.fn().mockResolvedValue('tt1234567');
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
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
      expect.stringContaining(
        'Vuoi richiedere questo film?\nhttps://www.imdb.com/it/title/tt1234567/'
      ),
      expect.objectContaining({
        reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }),
      })
    );
    expect(sendMessage.mock.calls.at(-1)?.[2]).not.toHaveProperty('link_preview_options');
  });
});

describe('message handler Matflix status', () => {
  it.each([
    ['up', '🟢 Matflix è online e raggiungibile.'],
    ['unreachable', '🔴 Matflix non è raggiungibile in questo momento.'],
    ['unknown', '🟠 Non riesco a verificare lo stato di Matflix in questo momento.'],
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
    ['up', '🟢 Matflix è online e raggiungibile.'],
    ['unreachable', '🔴 Matflix non è raggiungibile in questo momento.'],
    ['unknown', '🟠 Non riesco a verificare lo stato di Matflix in questo momento.'],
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
      expect(sendMessage).toHaveBeenCalledWith(10, '⏳ Sto verificando la connessione a Matflix…');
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
      expect(editMessageText).toHaveBeenCalledWith(10, 101, '🟢 Matflix è online e raggiungibile.');
      expect(editMessageText).toHaveBeenCalledWith(11, 202, '🟢 Matflix è online e raggiungibile.');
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
      '🟠 Non riesco a verificare lo stato di Matflix in questo momento.'
    );
  });
});

describe('message handler Plex availability', () => {
  it('shows the confirmation card without checking Plex at search time', async () => {
    const findContent = jest.fn().mockResolvedValue('tt1234567');
    const plex = buildPlex('present');
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      findContent,
      plex,
    });
    await handler(
      message('Arrival', {
        reply_to_message: { text: 'Ok, qual è il titolo del film?', from: { is_bot: true } },
      } as Partial<Message>)
    );
    expect(plex.find).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenNthCalledWith(1, 10, expect.stringContaining('Cerco il titolo'));
    expect(sendMessage).toHaveBeenNthCalledWith(
      2,
      10,
      expect.stringContaining('https://www.imdb.com/it/title/tt1234567/'),
      expect.objectContaining({
        reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }),
      })
    );
    expect(sendMessage.mock.calls.flat().join(' ')).not.toContain('già disponibile');
  });

  it.each(['absent', 'unknown', 'present'] as const)(
    'shows the confirmation card for Plex %s without a verification warning',
    async (status) => {
      const { api, sendMessage } = buildApi();
      const handler = createMessageHandler({
        api,
        store: buildStore(),
        logChannel: '-100',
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
        expect.stringContaining('https://www.imdb.com/it/title/tt1234567/'),
        expect.objectContaining({
          reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }),
        })
      );
      expect(sendMessage.mock.calls.flat().join(' ')).not.toContain('non riesco a verificare');
    }
  );
});

describe('message handler progress history', () => {
  it('keeps the progress message and sends the result as a new message', async () => {
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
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

describe('message handler season requests', () => {
  it.each(['present', 'absent', 'unknown'] as const)(
    'asks only to identify the series without querying Plex when it is %s',
    async (status) => {
      const plex = status === 'present' ? seriesPlex() : buildPlex(status);
      const { api, sendMessage } = buildApi();
      const handler = createMessageHandler({
        api,
        store: buildStore(),
        logChannel: '-100',
        findContent: jest.fn().mockResolvedValue('tt7654321'),
        plex,
      });
      await handler(
        message('Example', {
          reply_to_message: {
            text: 'Ok, qual è il titolo della serie TV?',
            from: { is_bot: true },
          },
        } as Partial<Message>)
      );
      expect(plex.find).not.toHaveBeenCalled();
      expect(sendMessage.mock.calls[1][1]).toBe(
        'È questa la serie?\nhttps://www.imdb.com/it/title/tt7654321/'
      );
      expect(sendMessage.mock.calls[1][2]).toEqual({
        reply_markup: {
          inline_keyboard: [
            [{ text: '👍 Sì, è questa', callback_data: 'sc:tt7654321' }],
            [{ text: '❌ No, cerca ancora', callback_data: 'retry series' }],
          ],
        },
      });
    }
  );
});

describe('message handler season selection and administration', () => {
  it('shows current coverage and a season-scoped confirmation', async () => {
    const plex = seriesPlex();
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100', plex });
    await handler(
      message('stagione 3', {
        reply_to_message: {
          text: 'Quale stagione vuoi richiedere per https://www.imdb.com/it/title/tt7654321/?',
          from: { is_bot: true },
        },
      } as Partial<Message>)
    );
    expect(sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('S03 su Plex: episodi da E01 a E08, nessuno mancante.'),
      { reply_markup: expect.objectContaining({ inline_keyboard: expect.any(Array) }) }
    );
    expect(JSON.stringify(sendMessage.mock.calls)).toContain('sr:');
    expect(JSON.stringify(sendMessage.mock.calls)).toContain('sc:tt7654321:back');
  });

  it('accepts S00 and rejects invalid season input without querying Plex', async () => {
    const plex = buildPlex('absent');
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100', plex });
    const reply = {
      text: 'Quale stagione vuoi richiedere per https://www.imdb.com/it/title/tt7654321/?',
      from: { is_bot: true },
    };
    await handler(message('tre', { reply_to_message: reply } as Partial<Message>));
    expect(plex.find).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenLastCalledWith(
      10,
      expect.stringContaining('Non riconosco'),
      expect.any(Object)
    );
    expect(sendMessage.mock.calls.at(-1)?.[1]).toContain(
      'https://www.imdb.com/it/title/tt7654321/'
    );
    expect(sendMessage.mock.calls.at(-1)?.[1]).not.toContain('per imdb.com/title/tt7654321');
    await handler(message('S00', { reply_to_message: reply } as Partial<Message>));
    expect(JSON.stringify(sendMessage.mock.calls)).toContain('sr:');
  });

  it('keeps accepting replies to legacy season prompts', async () => {
    const plex = buildPlex('absent');
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100', plex });

    await handler(
      message('3', {
        reply_to_message: {
          text: 'Quale stagione vuoi richiedere per imdb.com/title/tt7654321?',
          from: { is_bot: true },
        },
      } as Partial<Message>)
    );

    expect(plex.find).toHaveBeenCalledWith('tt7654321', 'series', undefined);
    expect(JSON.stringify(sendMessage.mock.calls)).toContain('sr:');
  });

  it('does not treat another bot message with an IMDb id as a season prompt', async () => {
    const plex = buildPlex('absent');
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store: buildStore(), logChannel: '-100', plex });

    await handler(
      message('3', {
        reply_to_message: {
          text: 'Dettagli: https://www.imdb.com/it/title/tt7654321/',
          from: { is_bot: true },
        },
      } as Partial<Message>)
    );

    expect(plex.find).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenLastCalledWith(10, expect.stringContaining('Non riconosco'));
  });

  it('resends only the requested season key', async () => {
    const store = buildStore();
    store.getRow.mockResolvedValue({
      id: 'imdb.com/title/tt7654321',
      season: 3,
      madeby: 'alice',
      users: '7',
      timestamp: '2026-07-18T12:00:00.000Z',
    });
    const { api, sendMessage } = buildApi();
    const handler = createMessageHandler({ api, store, logChannel: '-100' });
    await handler({
      ...message('/resend tt7654321 S03'),
      chat: { id: 7, type: 'private', first_name: 'Admin' },
      from: { id: 7, is_bot: false, first_name: 'Admin' },
    });
    expect(store.getRow).toHaveBeenCalledWith({
      id: 'imdb.com/title/tt7654321',
      season: 3,
    });
    expect(store.updateRequest).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'imdb.com/title/tt7654321', season: 3 }),
      expect.any(Object)
    );
    expect(sendMessage).toHaveBeenCalledWith(
      '-100',
      expect.stringContaining('Richiede: https://www.imdb.com/it/title/tt7654321/\nStagione: S03')
    );
  });
});
