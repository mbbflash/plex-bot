import type { CallbackQuery, Message } from 'grammy/types';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { newRequestKeyboard, presentSeriesKeyboard } from '../src/bot/templates';
import type { ContentType } from '../src/domain/content-type';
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

const searchCard = async (type: ContentType) => {
  const { api, methods } = buildApi();
  const handler = createMessageHandler({
    api,
    store: buildStore(),
    logChannel: LOG_CHANNEL,
    findContent: jest.fn().mockResolvedValue('tt1234567'),
  });
  await handler({
    chat: { id: 10 },
    from: { id: 7 },
    text: 'Lanterns',
    reply_to_message: {
      text:
        type === 'series'
          ? 'Ok, qual è il titolo della serie TV?'
          : 'Ok, qual è il titolo del film?',
      from: { is_bot: true },
    },
  } as unknown as Message);
  const options = methods.sendMessage.mock.calls[1][2] as {
    reply_markup: { inline_keyboard: { text: string }[][] };
  };
  return options.reply_markup.inline_keyboard.flat().map((button) => button.text);
};

/** Callback premuto su un messaggio che porta la tastiera indicata. */
const pressedOn = (data: string, keyboard?: { reply_markup: unknown }): CallbackQuery =>
  ({
    ...query(data),
    message: {
      ...query(data).message,
      ...(keyboard ? { reply_markup: keyboard.reply_markup } : {}),
    },
  }) as CallbackQuery;

describe('confirmation card labels', () => {
  it('names the whole-series request and the season choice on series cards', async () => {
    await expect(searchCard('series')).resolves.toEqual([
      '✅ Richiedi la serie',
      '📺 Stagione o episodi mancanti',
      '❌ Non cerco questo',
    ]);
  });

  it('keeps the plain request label on movie cards', async () => {
    await expect(searchCard('movie')).resolves.toEqual(['✅ Richiedi', '❌ Non cerco questo']);
  });
});

describe('new season shortcut', () => {
  it('lists the shortcuts in order with the unified season label', () => {
    const texts = presentSeriesKeyboard('tt1234567', 1, LOG_MSG_ID)
      .reply_markup.inline_keyboard.flat()
      .map((button) => button.text);

    expect(texts).toEqual([
      '🔄 Nuovi episodi S01',
      '🆕 Nuova stagione S02',
      '📺 Altra stagione o episodi',
      '🔎 Fai una nuova richiesta',
    ]);
  });

  it('confirms a season missing from Plex and keeps the log reference', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });

    await handler(query(`season:update:tt1234567:2:${LOG_MSG_ID}`));

    const confirmation = userMessage(methods, 'Vuoi inoltrare la richiesta per S02?');
    expect(confirmation?.[1]).toContain('S02 non è attualmente presente');
    expect(callbackData(confirmation?.[2])).toContain(`series-season:tt1234567:2:${LOG_MSG_ID}`);
  });
});

describe('keyboard after a season choice', () => {
  const press = async (data: string, keyboard?: { reply_markup: unknown }) => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });
    await handler(pressedOn(data, keyboard));
    return methods.editMessageReplyMarkup.mock.calls[0];
  };

  it.each([`season:update:tt1234567:1:${LOG_MSG_ID}`, `season:start:tt1234567:${LOG_MSG_ID}`])(
    'keeps only the new-request button on the present outcome (%s)',
    async (data) => {
      const call = await press(data, presentSeriesKeyboard('tt1234567', 1, LOG_MSG_ID));

      expect(call).toEqual([10, 10, newRequestKeyboard]);
    }
  );

  it('clears the confirmation card, which has no new-request button', async () => {
    const card = {
      reply_markup: {
        inline_keyboard: [
          [{ text: '✅ Richiedi la serie', callback_data: 'series:tt1234567' }],
          [{ text: '📺 Stagione o episodi mancanti', callback_data: 'season:start:tt1234567' }],
        ],
      },
    };

    const call = await press('season:start:tt1234567', card);

    expect(call).toEqual([10, 10, { reply_markup: { inline_keyboard: [] } }]);
  });

  it('clears the keyboard when the callback carries no markup', async () => {
    const call = await press('season:start:tt1234567');

    expect(call).toEqual([10, 10, { reply_markup: { inline_keyboard: [] } }]);
  });
});

describe('season prompt for missing episodes', () => {
  it('explains how to report missing episodes and keeps the reference last', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });

    await handler(query(`season:start:tt1234567:${LOG_MSG_ID}`));

    const prompt = String(methods.sendMessage.mock.calls.at(-1)?.[1]);
    expect(prompt).toMatch(/^Quale stagione vuoi richiedere per /);
    expect(prompt).toContain(
      "Se mancano degli episodi, indica la stagione a cui appartengono: segnalerò all'admin fin dove arriva Plex."
    );
    expect(prompt.endsWith(`Rif. #${LOG_MSG_ID}`)).toBe(true);
  });

  it('labels the season confirmation for missing episodes', async () => {
    const { api, methods } = buildApi();
    const handler = createCallbackQueryHandler({
      api,
      store: buildStore(),
      logChannel: LOG_CHANNEL,
      plex: plexWith(show('1', [1])),
    });

    await handler(query(`season:update:tt1234567:1:${LOG_MSG_ID}`));

    expect(JSON.stringify(userMessage(methods, 'S01E05')?.[2])).toContain(
      '✅ Richiedi S01 / episodi mancanti'
    );
  });
});
