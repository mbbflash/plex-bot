import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CallbackQuery, Message } from 'grammy/types';
import { InputFile } from 'grammy';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { startMenuOptions } from '../src/bot/start-menu';
import {
  CREDITS_CAPTION,
  IMDB_URL,
  PLEX_URL,
  sendProjectCredits,
  TMDB_ATTRIBUTION_NOTICE,
  TMDB_URL,
} from '../src/bot/tmdb-credits';
import type { TelegramApi } from '../src/bot/types';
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
    sendDocument: jest.fn().mockResolvedValue({ chat: { id: 7 }, message_id: 1 }),
    sendMessage: jest.fn().mockResolvedValue({ chat: { id: 7 }, message_id: 2 }),
  };
  return { telegram: methods as unknown as TelegramApi, methods };
};

describe('TMDB approved logo and attribution', () => {
  it('keeps the verified official SVG without geometry or color changes', () => {
    const asset = readFileSync(resolve('assets/tmdb/blue-short.svg'));
    const text = asset.toString('utf8');

    expect(createHash('sha256').update(asset).digest('hex')).toBe(
      '6d8a6bcec835649ece77876b6cef964d2b2939d988dbfc798c7842d6a6b5da64'
    );
    expect(text).toContain('viewBox="0 0 273.42 35.52"');
    expect(text).toContain('#90cea1');
    expect(text).toContain('#00b3e5');
    expect(text).not.toContain('transform=');
  });

  it('credits IMDb, Plex, and TMDB with their links', async () => {
    const { telegram, methods } = api();

    await sendProjectCredits(telegram, 7);

    const [chatId, document, options] = methods.sendDocument.mock.calls[0];
    expect(chatId).toBe(7);
    expect(document).toBeInstanceOf(InputFile);
    expect(options).toEqual(
      expect.objectContaining({
        caption: expect.stringContaining(TMDB_ATTRIBUTION_NOTICE),
        reply_markup: {
          inline_keyboard: [
            [expect.objectContaining({ url: IMDB_URL })],
            [expect.objectContaining({ url: PLEX_URL })],
            [expect.objectContaining({ url: TMDB_URL })],
          ],
        },
      })
    );
    expect(CREDITS_CAPTION).toContain('IMDb');
    expect(CREDITS_CAPTION).toContain('Plex');
    expect(CREDITS_CAPTION).toContain('not endorsed, certified');
  });

  it('keeps credits out of the help/start menu', () => {
    expect(startMenuOptions().reply_markup.inline_keyboard.flat()).not.toContainEqual({
      text: 'Crediti',
      callback_data: 'credits',
    });
  });
});

describe('TMDB credits routes', () => {
  it('registers the /crediti message route', async () => {
    const { telegram, methods } = api();
    const handler = createMessageHandler({ api: telegram, store: store(), logChannel: '-100' });

    await handler({ chat: { id: 7 }, text: '/crediti' } as Message);

    expect(methods.sendDocument).toHaveBeenCalledTimes(1);
  });

  it('allows the credits callback without a username', async () => {
    const { telegram, methods } = api();
    const handler = createCallbackQueryHandler({
      api: telegram,
      store: store(),
      logChannel: '-100',
    });
    const query = {
      id: 'credits-query',
      from: { id: 7, is_bot: false, first_name: 'Anon' },
      data: 'credits',
      message: { message_id: 10, date: 1_700_000_000, chat: { id: 7, type: 'private' } },
    } as CallbackQuery;

    await handler(query);

    expect(methods.answerCallbackQuery).toHaveBeenCalledWith('credits-query');
    expect(methods.sendDocument).toHaveBeenCalledTimes(1);
    expect(methods.sendMessage).not.toHaveBeenCalled();
  });
});
