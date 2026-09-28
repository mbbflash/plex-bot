import type { Message } from 'grammy/types';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { newRequestKeyboard, presentSeriesKeyboard } from '../src/bot/templates';
import {
  buildApi,
  buildStore,
  callbackData,
  LOG_CHANNEL,
  LOG_MSG_ID,
  plexWith,
  query,
  show,
  userMessage,
} from './support/present-series';

describe('present series outcome keyboard', () => {
  it('offers the latest-season shortcut, another season and a new request', async () => {
    const store = buildStore();
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });

    await handler(query('series:tt1234567'));

    // Il log viene pubblicato prima dell'esito e la riga nasce con il suo riferimento.
    expect(methods.sendMessage.mock.calls[1][0]).toBe(LOG_CHANNEL);
    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completata', chat_id: '-100', msg_id: String(LOG_MSG_ID) })
    );
    const outcome = userMessage(methods, 'non è stata inoltrata');
    expect(outcome?.[2]).toEqual(presentSeriesKeyboard('tt1234567', 1, LOG_MSG_ID));
    expect(callbackData(outcome?.[2])).toEqual([
      `season:update:tt1234567:1:${LOG_MSG_ID}`,
      `season:update:tt1234567:2:${LOG_MSG_ID}`,
      `season:start:tt1234567:${LOG_MSG_ID}`,
      'start:new',
    ]);
  });

  it('uses the highest regular season across libraries', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1, 2]), show('2', [3])),
    });

    await handler(query('series:tt1234567'));

    expect(JSON.stringify(userMessage(methods, 'non è stata inoltrata'))).toContain(
      'Nuovi episodi S03'
    );
    expect(JSON.stringify(userMessage(methods, 'non è stata inoltrata'))).toContain(
      'Nuova stagione S04'
    );
  });

  it('omits the shortcut when only specials are present', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [])),
    });

    await handler(query('series:tt1234567'));

    expect(callbackData(userMessage(methods, 'non è stata inoltrata')?.[2])).toEqual([
      `season:start:tt1234567:${LOG_MSG_ID}`,
      'start:new',
    ]);
  });

  it('keeps only the new-request button for movies', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: {
        find: jest.fn().mockResolvedValue({
          status: 'present',
          entries: [{ libraryId: '1', libraryTitle: 'Film', details: { kind: 'movie' } }],
        }),
      },
    });

    await handler(query('movie:tt1234567'));

    expect(userMessage(methods, 'non è stata inoltrata')?.[2]).toEqual(newRequestKeyboard);
  });
});

describe('present series outcome logging fallbacks', () => {
  it('saves the row without reference and omits it from buttons when the channel fails', async () => {
    const store = buildStore();
    const { api, methods } = buildApi();
    methods.sendMessage.mockImplementation((chatId: number | string) =>
      chatId === LOG_CHANNEL
        ? Promise.reject(new Error('channel down'))
        : Promise.resolve({ chat: { id: 10 }, message_id: 50 })
    );
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });

    await handler(query('series:tt1234567'));

    expect(store.saveRequest.mock.calls[0][0].msg_id).toBeUndefined();
    expect(callbackData(userMessage(methods, 'non è stata inoltrata')?.[2])).toEqual([
      'season:update:tt1234567:1',
      'season:update:tt1234567:2',
      'season:start:tt1234567',
      'start:new',
    ]);
  });

  it('omits the reference when the sheet write fails', async () => {
    const store = buildStore();
    store.saveRequest.mockRejectedValue(new Error('sheet down'));
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store,
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });

    await handler(query('series:tt1234567'));

    expect(callbackData(userMessage(methods, 'non è stata inoltrata')?.[2])).toContain(
      'season:update:tt1234567:1'
    );
  });

  it('keeps every generated callback within the 64-byte Telegram limit', () => {
    const imdbId = 'tt1234567890';
    const keyboard = presentSeriesKeyboard(imdbId, 9999, 99_999_999_999);
    const confirm = `series-season:${imdbId}:9999:99999999999`;
    for (const data of [...callbackData(keyboard), confirm]) {
      expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    }
  });
});

describe('season flow from a present series', () => {
  it('shows the season confirmation directly from the shortcut', async () => {
    const plex = plexWith(show('1', [1]));
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex,
    });

    await handler(query(`season:update:tt1234567:1:${LOG_MSG_ID}`));

    expect(methods.editMessageReplyMarkup).toHaveBeenCalledWith(10, 10, {
      reply_markup: { inline_keyboard: [] },
    });
    expect(plex.find).toHaveBeenCalledWith('tt1234567', 'series');
    const confirmation = userMessage(methods, 'S01E05');
    expect(confirmation?.[1]).toContain('Vuoi inoltrare la richiesta per S01?');
    expect(callbackData(confirmation?.[2])).toEqual([
      `series-season:tt1234567:1:${LOG_MSG_ID}`,
      `season:start:tt1234567:${LOG_MSG_ID}`,
    ]);
  });

  it('carries the reference through another season, invalid input and a season change', async () => {
    const plex = plexWith(show('1', [1]));
    const { api, methods } = buildApi();
    const dependencies = { api, store: buildStore(), logChannel: LOG_CHANNEL, plex };
    const callbacks = createCallbackQueryHandler(dependencies);
    const messages = createMessageHandler(dependencies);
    const reply = (text: string) =>
      messages({
        message_id: 60,
        date: 1_700_000_000,
        chat: { id: 10, type: 'private' },
        from: { id: 7, is_bot: false, first_name: 'Alice' },
        text,
        reply_to_message: {
          text: String(methods.sendMessage.mock.calls.at(-1)?.[1]),
          from: { is_bot: true },
        },
      } as unknown as Message);

    await callbacks(query(`season:start:tt1234567:${LOG_MSG_ID}`));
    expect(methods.sendMessage.mock.calls.at(-1)?.[1]).toContain(`Rif. #${LOG_MSG_ID}`);
    await reply('due e mezzo');
    expect(methods.sendMessage.mock.calls.at(-1)?.[1]).toContain(`Rif. #${LOG_MSG_ID}`);
    await reply('2');
    expect(JSON.stringify(methods.sendMessage.mock.calls.at(-1))).toContain(
      `season:start:tt1234567:${LOG_MSG_ID}`
    );
    await callbacks(query(`season:start:tt1234567:${LOG_MSG_ID}`));
    await reply('3');

    expect(callbackData(methods.sendMessage.mock.calls.at(-1)?.[2])).toContain(
      `series-season:tt1234567:3:${LOG_MSG_ID}`
    );
  });

  it('keeps legacy prompts and buttons working without a reference', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });

    await handler(query('season:start:tt1234567'));

    expect(methods.sendMessage.mock.calls.at(-1)?.[1]).not.toContain('Rif.');
  });
});
