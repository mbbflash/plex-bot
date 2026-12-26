import { GrammyError } from 'grammy';
import type { CallbackQuery, Message } from 'grammy/types';
import { handleRecapCallback, handleRecapCommand } from '../../src/bot/handlers/recap-handler';
import { Recap } from '../../src/bot/recap/recap';
import type { TelegramApi } from '../../src/bot/types';
import type { LibraryTitle } from '../../src/domain/recap-news';
import { BotDatabase } from '../../src/infrastructure/bot-database';
import { localDatabase } from '../../src/infrastructure/local-database';
import { SqlRecap } from '../../src/infrastructure/sql-recap';

export const ADMIN = '-1001';
export const PUBLIC = '-1002';
const film = (id: number): LibraryTitle => ({
  keys: [`tt${id}`],
  kind: 'film',
  title: `Titolo ${id}`,
  addedAt: id,
  seasons: [],
});
export const refusal = (code: number) =>
  new GrammyError('refused', { ok: false, error_code: code, description: 'x' }, 'sendPhoto', {});

export const setup = async (existing = 5) => {
  let now = Date.parse('2026-12-10T12:00:00Z');
  const library = Array.from({ length: existing }, (_, index) => film(index + 1));
  const sql = localDatabase();
  const store = new SqlRecap(sql, new BotDatabase(sql));
  const api = {
    sendMessage: jest.fn(async (..._args: unknown[]) => ({})),
    sendPhoto: jest.fn(async (..._args: unknown[]) => ({})),
    editMessageText: jest.fn(async (..._args: unknown[]) => ({})),
    answerCallbackQuery: jest.fn(async (..._args: unknown[]) => true),
    getChatMember: jest.fn(async (_chat: unknown, user: number) => ({
      status: user === 1 ? 'administrator' : 'member',
    })),
  };
  const read = jest.fn(async () => ({ titles: library, warnings: [] as string[] }));
  const schedule = jest.fn(async () => {});
  const recap = new Recap(
    {
      store,
      channel: PUBLIC,
      words: { greeting: 'Ciao!', closing: 'Fine.' },
      covers: Array.from({ length: 13 }, (_, index) => `https://bot.test/${index}.png`),
      library: read,
      schedule,
      now: () => now,
    },
    api as unknown as TelegramApi,
    ADMIN
  );
  const deps = { api: api as unknown as TelegramApi, logChannel: ADMIN, recap };
  const press = (action: string, { user = 1, chat = ADMIN, id = store.draft?.id } = {}) =>
    handleRecapCallback(
      {
        id: 'q',
        data: `rc:${action}:${id}`,
        from: { id: user, is_bot: false, first_name: 'A' },
        message: { message_id: 9, chat: { id: Number(chat), type: 'channel' } },
      } as unknown as CallbackQuery,
      deps
    );
  const command = (text: string, chat = ADMIN) =>
    handleRecapCommand(
      {
        text,
        chat: { id: Number(chat), type: 'channel' },
        sender_chat: { id: Number(chat) },
      } as unknown as Message,
      deps
    );
  const sent = (chat: string) =>
    [...api.sendPhoto.mock.calls, ...api.sendMessage.mock.calls].filter(([to]) => to === chat);
  await recap.run();
  return {
    api,
    store,
    recap,
    read,
    schedule,
    library,
    press,
    command,
    sent,
    at: (date: string) => {
      now = Date.parse(date);
    },
    add: (count: number) => {
      for (let index = 0; index < count; index += 1) {
        library.push(film(1000 + library.length));
      }
    },
  };
};
