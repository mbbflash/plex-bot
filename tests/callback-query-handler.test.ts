import { seasonToken } from './support/present-series';
import { mergeSeasonIntent, seasonIntent } from '../src/domain/season-intent';
import { mockRequestStore } from './support/mock-request-store';
/* eslint-disable max-lines -- Integrated callback scenarios cover both whole-title and season requests. */
import type { CallbackQuery } from 'grammy/types';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import type { TelegramApi } from '../src/bot/types';
import type { RequestRecord } from '../src/domain/request';
import type { PlexAvailability } from '../src/domain/plex-availability';
import type { LocalizedMetadataProvider } from '../src/domain/content-metadata';
import { newRequestKeyboard, start as startTemplate } from '../src/bot/templates';
import { startMenuOptions } from '../src/bot/start-menu';

const completionOptions = { parse_mode: 'MarkdownV2', ...newRequestKeyboard };

const buildStore = mockRequestStore;

const buildApi = () => {
  const methods = {
    answerCallbackQuery: jest.fn().mockResolvedValue(true),
    editMessageReplyMarkup: jest.fn().mockResolvedValue(true),
    editMessageText: jest.fn().mockResolvedValue(true),
    sendMessage: jest.fn().mockResolvedValue({ chat: { id: -100 }, message_id: 99 }),
    getChatMember: jest.fn().mockResolvedValue({ status: 'administrator' }),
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

const seasonPlex = (episode = 8): jest.Mocked<PlexAvailability> => ({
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
              episodeCount: episode,
              episodes: Array.from({ length: episode }, (_, index) => index + 1),
              latestEpisode: { episode },
            },
          ],
          latestEpisode: { season: 3, episode },
        },
      },
    ],
  }),
});

const metadataResult = (
  result: Awaited<ReturnType<LocalizedMetadataProvider['find']>>
): jest.Mocked<LocalizedMetadataProvider> => ({ find: jest.fn().mockResolvedValue(result) });

describe('callback query handler', () => {
  it('creates and links a new request', async () => {
    const store = buildStore();
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100' });

    await handler(query());

    expect(methods.answerCallbackQuery).toHaveBeenCalledWith('query-1');
    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'imdb.com/title/tt1234567',
        madeby: 'alice',
        // La data del pulsante premuto non conta: può essere di settimane prima.
        timestamp: expect.not.stringMatching(/^2023/),
        users: '7',
      })
    );
    expect(store.updateRequest).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'imdb.com/title/tt1234567' }),
      { chat_id: '-100', msg_id: '99' }
    );
    expect(methods.sendMessage).toHaveBeenCalledWith(
      '-100',
      expect.any(String),
      expect.objectContaining({
        link_preview_options: {
          url: 'https://www.imdb.com/it/title/tt1234567/',
          prefer_small_media: true,
        },
      })
    );
  });
});

describe('callback query metadata enrichment', () => {
  it('best-effort enriches a new request with valid normalized metadata', async () => {
    const store = buildStore();
    const metadata = metadataResult({
      status: 'available',
      title: 'Matrix',
      year: 1999,
      contentType: 'movie',
      acquiredAt: '2026-07-18T12:00:00.000Z',
    });
    const { api } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', metadata });

    await handler(query({ data: 'movie:tt0133093' }));

    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'imdb.com/title/tt0133093',
        title: 'Matrix',
        year: '1999',
        content_type: 'movie',
        metadata_updated_at: '2026-07-18T12:00:00.000Z',
      })
    );
  });

  it('still creates a request when metadata lookup fails', async () => {
    const store = buildStore();
    const metadata: jest.Mocked<LocalizedMetadataProvider> = {
      find: jest.fn().mockRejectedValue(new Error('IMDb unavailable')),
    };
    const { api } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', metadata });

    await handler(query({ data: 'movie:tt0133093' }));

    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.not.objectContaining({ title: expect.anything() })
    );
  });

  it('completes missing metadata on the same open row while joining', async () => {
    const existing: RequestRecord = {
      id: 'imdb.com/title/tt0133093',
      madeby: 'bob',
      users: '8',
      timestamp: '2026-07-17T12:00:00.000Z',
      status: 'attesa',
    };
    const store = buildStore();
    store.getRow.mockResolvedValue(existing);
    const metadata = metadataResult({
      status: 'available',
      title: 'Matrix',
      year: 1999,
      contentType: 'movie',
      acquiredAt: '2026-07-18T12:00:00.000Z',
    });
    const { api } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', metadata });

    await handler(query({ data: 'movie:tt0133093' }));

    expect(store.addUser).toHaveBeenCalledWith(existing, 7, 'query-1');
    expect(store.updateMetadata).toHaveBeenCalledWith(existing, {
      title: 'Matrix',
      year: '1999',
      content_type: 'movie',
      metadata_updated_at: '2026-07-18T12:00:00.000Z',
    });
    expect(store.updateRequest).not.toHaveBeenCalledWith(
      existing,
      expect.objectContaining({ madeby: expect.anything(), timestamp: expect.anything() })
    );
  });
});

describe('callback query status updates', () => {
  it('applies a final status and notifies every requester', async () => {
    const request: RequestRecord = {
      chat_id: '-100',
      msg_id: '10',
      id: 'imdb.com/title/tt1234567',
      madeby: 'alice',
      users: '7&8',
      timestamp: '2020-07-01T14:07:45.000Z',
    };
    const store = buildStore();
    store.getRow.mockResolvedValue(request);
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100' });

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

    expect(store.updateRequest).toHaveBeenCalledWith(
      request,
      expect.objectContaining({ status: 'completata' })
    );
    expect(methods.sendMessage).toHaveBeenCalledTimes(2);
    expect(methods.sendMessage).toHaveBeenCalledWith(
      7,
      expect.stringContaining('completata'),
      completionOptions
    );
  });

  it('omits the new-request button on stall and deny notifications', async () => {
    const request: RequestRecord = {
      chat_id: '-100',
      msg_id: '10',
      id: 'imdb.com/title/tt1234567',
      madeby: 'alice',
      users: '7',
      timestamp: '2020-07-01T14:07:45.000Z',
    };
    const store = buildStore();
    store.getRow.mockResolvedValue(request);
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100' });

    await handler(
      query({
        data: 'stall',
        message: {
          message_id: 10,
          date: 1_700_000_000,
          chat: { id: -100, type: 'supergroup' },
          text: 'Richiede: imdb.com/title/tt1234567\nStato: 📨 Nuova',
        },
      } as Partial<CallbackQuery>)
    );

    expect(methods.sendMessage).toHaveBeenCalledWith(7, expect.stringContaining('in pausa'), {
      parse_mode: 'MarkdownV2',
    });
  });
});

describe('callback query handler Plex availability', () => {
  it('logs the attempt as completata and posts to the log channel without buttons when present', async () => {
    const store = buildStore();
    const plex = plexResult('present');
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: '-100',
      plex,
    });
    await handler(query({ data: 'movie:tt1234567' }));
    // Senza titolo IMDb in cache il controllo parte senza opzioni.
    expect(plex.find).toHaveBeenCalledWith('tt1234567', 'movie', undefined);
    expect(store.getRow).toHaveBeenCalledWith({ action_id: 'query-1' });
    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'imdb.com/title/tt1234567',
        madeby: 'alice',
        status: 'completata',
      })
    );
    // L'utente riceve comunque il messaggio di disponibilità.
    expect(methods.sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('già disponibile')
    );
    // Il canale di log riceve un messaggio "già soddisfatta" senza tastiera inline.
    expect(methods.sendMessage).toHaveBeenCalledWith(
      '-100',
      expect.stringContaining('C’era già su Plex'),
      expect.anything()
    );
    const channelCall = methods.sendMessage.mock.calls.find((call) => call[0] === '-100');
    expect(channelCall?.[2]).not.toHaveProperty('reply_markup');
  });

  it('passes the cached IMDb title to the movie confirmation check', async () => {
    const plex = plexResult('absent');
    const metadata: jest.Mocked<LocalizedMetadataProvider> = {
      find: jest.fn().mockResolvedValue({ status: 'unavailable' }),
      cached: jest.fn().mockReturnValue({
        status: 'available',
        title: 'Avatar',
        contentType: 'movie',
        acquiredAt: '2026-09-29T00:00:00.000Z',
      }),
    };
    const handler = createCallbackQueryHandler({
      api: buildApi().api,
      store: buildStore(),
      logChannel: '-100',
      plex,
      metadata,
    });

    await handler(query({ data: 'movie:tt1234567' }));

    expect(plex.find).toHaveBeenCalledWith('tt1234567', 'movie', { title: 'Avatar' });
    expect(metadata.cached).toHaveBeenCalledWith('tt1234567', 'movie');
  });

  it('records a separate completata row for each confirmation of a present title', async () => {
    const store = buildStore();
    const plex = plexResult('present');
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', plex });
    await handler(
      query({
        data: 'movie:tt1234567',
        from: { id: 7, username: 'alice' } as CallbackQuery['from'],
      })
    );
    await handler(
      query({
        id: 'query-2',
        data: 'movie:tt1234567',
        from: { id: 8, username: 'bob' } as CallbackQuery['from'],
      })
    );
    expect(store.saveRequest).toHaveBeenCalledTimes(2);
    const channelCalls = methods.sendMessage.mock.calls.filter((call) => call[0] === '-100');
    expect(channelCalls).toHaveLength(2);
  });
});

describe('callback query handler Plex availability fallbacks', () => {
  it('still tells the user about availability when logging the satisfied request fails', async () => {
    const store = buildStore();
    store.saveRequest.mockRejectedValue(new Error('sheet down'));
    const plex = plexResult('present');
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', plex });
    await expect(handler(query({ data: 'movie:tt1234567' }))).resolves.toBeUndefined();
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
        plex: plexResult(status),
      });
      await handler(query({ data: 'movie:tt1234567' }));
      expect(store.getRow).toHaveBeenCalled();
      expect(store.saveRequest).toHaveBeenCalled();
      expect(methods.sendMessage).toHaveBeenCalledWith(
        10,
        status === 'unknown'
          ? expect.stringContaining('non riesco a verificare la disponibilità')
          : expect.not.stringContaining('non riesco a verificare la disponibilità'),
        newRequestKeyboard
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
      plex: plexResult('unknown'),
    });

    await handler(query({ data: 'movie:tt1234567' }));

    expect(methods.editMessageReplyMarkup).toHaveBeenCalledWith(10, 10, expect.any(Object));
    expect(methods.sendMessage).toHaveBeenCalledWith(10, expect.stringContaining('Sto inoltrando'));
    expect(methods.sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('non riesco a verificare la disponibilità'),
      newRequestKeyboard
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

describe('callback query handler season requests', () => {
  it('starts a stateless season prompt without querying Plex', async () => {
    const plex = seasonPlex();
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      plex,
    });
    await handler(query({ data: 'season:start:tt7654321' }));
    expect(methods.sendMessage).toHaveBeenCalledWith(10, expect.stringContaining('tt7654321'), {
      reply_markup: { force_reply: true },
    });
  });

  it('creates a season request even when that season is present', async () => {
    const store = buildStore();
    const plex = seasonPlex(9);
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100', plex });
    await handler(
      query({
        data: await seasonToken(store, 'tt7654321', 3, await plex.find('tt7654321', 'series')),
      })
    );
    expect(plex.find).toHaveBeenCalledWith('tt7654321', 'series', { skipRecent: true });
    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'imdb.com/title/tt7654321', season: 3 })
    );
    expect(methods.sendMessage).toHaveBeenCalledWith(
      '-100',
      expect.stringContaining('S03E09'),
      expect.anything()
    );
  });
});

describe('callback query handler season lifecycle', () => {
  it('deduplicates using the same season key', async () => {
    const existing: RequestRecord = {
      id: 'imdb.com/title/tt7654321',
      season: 3,
      madeby: 'alice',
      users: '8',
      timestamp: '2026-07-18T12:00:00.000Z',
    };
    const store = buildStore();
    const plex = seasonPlex();
    existing.season_intents = mergeSeasonIntent(
      undefined,
      seasonIntent('tt7654321', 3, await plex.find('tt7654321', 'series')),
      '8'
    );
    store.getRow.mockResolvedValue(existing);
    const { api } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: '-100',
      plex,
    });
    await handler(
      query({
        data: await seasonToken(store, 'tt7654321', 3, await plex.find('tt7654321', 'series')),
      })
    );
    expect(store.getRow).toHaveBeenCalledWith(expect.objectContaining({ season: 3 }));
    expect(store.addUser).toHaveBeenCalledWith(existing, 7, 'query-1', expect.any(Object));
    expect(store.saveRequest).not.toHaveBeenCalled();
  });

  it('closes only the season encoded in the admin log and identifies it in notifications', async () => {
    const request: RequestRecord = {
      chat_id: '-100',
      msg_id: '10',
      id: 'imdb.com/title/tt7654321',
      season: 3,
      madeby: 'alice',
      users: '7&8',
      timestamp: '2026-07-18T12:00:00.000Z',
    };
    const store = buildStore();
    store.getRow.mockResolvedValue(request);
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100' });
    await handler(
      query({
        data: 'success',
        message: {
          message_id: 10,
          date: 1_700_000_000,
          chat: { id: -100, type: 'supergroup' },
          text: 'Richiede: imdb.com/title/tt7654321\nStagione: S03\nStato: 📨 Nuova',
        },
      } as Partial<CallbackQuery>)
    );
    expect(store.getRow).toHaveBeenCalledWith({ chat_id: '-100', msg_id: '10' });
    expect(methods.sendMessage).toHaveBeenCalledWith(
      7,
      expect.stringContaining('S03'),
      completionOptions
    );
  });

  it('does not start a season flow for a user without a username', async () => {
    const store = buildStore();
    const { api } = buildApi();
    const handler = createCallbackQueryHandler({ api, store, logChannel: '-100' });
    await handler(
      query({
        data: 'series-season:tt7654321:3',
        from: { id: 7, first_name: 'Alice', is_bot: false },
      })
    );
    expect(store.saveRequest).not.toHaveBeenCalled();
  });
});

describe('callback query handler new request button', () => {
  it('reopens the start menu on the start:new callback', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
    });

    await handler(query({ data: 'start:new' }));

    expect(methods.sendMessage).toHaveBeenCalledWith(10, startTemplate, startMenuOptions());
    expect(methods.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('attaches the new-request button when the content is already on Plex', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      plex: plexResult('present'),
    });

    await handler(query({ data: 'movie:tt1234567' }));

    const userCall = methods.sendMessage.mock.calls.find(
      (call) => call[0] === 10 && typeof call[1] === 'string' && call[1].includes('Libreria')
    );
    expect(userCall?.[2]).toEqual(newRequestKeyboard);
  });

  it('attaches the new-request button when a fresh request is forwarded', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: '-100',
      plex: plexResult('absent'),
    });

    await handler(query({ data: 'movie:tt1234567' }));

    const userCall = methods.sendMessage.mock.calls.find(
      (call) => call[0] === 10 && typeof call[1] === 'string' && call[1].includes('inoltrata')
    );
    expect(userCall?.[2]).toEqual(newRequestKeyboard);
  });

  it('attaches the new-request button when a season request is forwarded', async () => {
    const { api, methods } = buildApi();
    const store = buildStore();
    const plex = seasonPlex(9);
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: '-100',
      plex,
    });

    await handler(
      query({
        data: await seasonToken(store, 'tt7654321', 3, await plex.find('tt7654321', 'series')),
      })
    );

    const userCall = methods.sendMessage.mock.calls.find(
      (call) => call[0] === 10 && typeof call[1] === 'string' && call[1].includes('inoltrata')
    );
    expect(userCall?.[2]).toEqual(newRequestKeyboard);
  });
});

describe('callback query handler new request button on join outcomes', () => {
  it('attaches the new-request button when a new user joins an open request', async () => {
    const existing: RequestRecord = {
      id: 'imdb.com/title/tt1234567',
      madeby: 'bob',
      users: '8',
      timestamp: '2026-07-18T12:00:00.000Z',
      status: 'attesa',
    };
    const store = buildStore();
    store.getRow.mockResolvedValue(existing);
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: '-100',
      plex: plexResult('absent'),
    });

    await handler(query({ data: 'movie:tt1234567' }));

    const userCall = methods.sendMessage.mock.calls.find(
      (call) => call[0] === 10 && typeof call[1] === 'string' && call[1].includes('richiesto')
    );
    expect(userCall?.[2]).toEqual(newRequestKeyboard);
  });

  it('attaches the new-request button when the user is already on the waiting list', async () => {
    const existing: RequestRecord = {
      id: 'imdb.com/title/tt1234567',
      madeby: 'alice',
      users: '7',
      timestamp: '2026-07-18T12:00:00.000Z',
      status: 'attesa',
    };
    const store = buildStore();
    store.getRow.mockResolvedValue(existing);
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: '-100',
      plex: plexResult('absent'),
    });

    await handler(query({ data: 'movie:tt1234567' }));

    const userCall = methods.sendMessage.mock.calls.find(
      (call) => call[0] === 10 && typeof call[1] === 'string' && call[1].includes('lista di utenti')
    );
    expect(userCall?.[2]).toEqual(newRequestKeyboard);
  });
});
