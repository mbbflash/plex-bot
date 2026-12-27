import type { TmdbSwitch } from '../../src/domain/tmdb-switch';
import type { Transformer } from 'grammy';
import type { BotFullInfo } from 'grammy/types';
import { createPlexBot } from '../../src/bot/create-bot';
import type { AccessUser, UserAccessStore } from '../../src/domain/user-access';
import { mockRequestStore } from './mock-request-store';
import { memoryUserAccess } from './user-access';

export const ADMIN = 1;
export const LOG = -100;
type Payload = Record<string, unknown>;

const botInfo = { id: 99, is_bot: true, first_name: 'Bot', username: 'plex_bot' } as BotFullInfo;
const channel = { id: LOG, type: 'channel' as const, title: 'Admin' };
const privateChat = (id: number) => ({ id, type: 'private' as const, first_name: `Nome${id}` });
const sender = (id: number) => ({
  id,
  is_bot: false,
  first_name: `Nome${id}`,
  username: `nick${id}`,
});

interface Options {
  users?: AccessUser[];
  access?: UserAccessStore;
  label?: string;
  tmdb?: TmdbSwitch;
  tvAttributionLogoUrl?: string;
  creditsImages?: { plain?: string; withTmdb?: string };
}

/** Bot completo con Telegram simulato: ogni prova attraversa davvero tutti gli ingressi. */
export const accessBot = (options: Options = {}) => {
  const memory = memoryUserAccess(...(options.users ?? []));
  const calls: { method: string; payload: Payload }[] = [];
  const unreachable = new Set<number>();
  const requests = mockRequestStore();
  requests.getRecoverableRequests = jest.fn().mockResolvedValue([]);
  const bot = createPlexBot({
    token: '99:test',
    botInfo,
    logChannel: String(LOG),
    store: requests,
    access: memory.store,
    ...options,
  });
  const respond = (method: string, payload: Payload): unknown => {
    if (method === 'getChatMember') {
      return { status: payload.user_id === ADMIN ? 'creator' : 'member' };
    }
    if (method === 'getMe') {
      return botInfo;
    }
    if (method === 'getChat') {
      return { ...privateChat(Number(payload.chat_id)), first_name: 'Da Telegram' };
    }
    return { message_id: calls.length, date: 1, chat: privateChat(1), text: 'ok' };
  };
  bot.api.config.use((async (_previous: unknown, method: string, payload: Payload) => {
    calls.push({ method, payload });
    if (method === 'sendMessage' && unreachable.has(Number(payload.chat_id))) {
      return { ok: false, error_code: 403, description: 'Forbidden: bot was blocked' };
    }
    return { ok: true, result: respond(method, payload) };
  }) as unknown as Transformer);

  let update = 0;
  const message = (from: number, extra: Payload) =>
    bot.handleUpdate({
      update_id: ++update,
      message: {
        message_id: update,
        date: 1,
        chat: privateChat(from),
        from: sender(from),
        ...extra,
      },
    } as Parameters<typeof bot.handleUpdate>[0]);
  const press = (from: number, data: string, chat: object = privateChat(from)) =>
    bot.handleUpdate({
      update_id: ++update,
      callback_query: {
        id: `q${update}`,
        from: sender(from),
        chat_instance: 'x',
        data,
        message: { message_id: 5, date: 1, chat, text: 'x' },
      },
    } as Parameters<typeof bot.handleUpdate>[0]);
  return {
    bot,
    requests,
    users: memory.users,
    calls,
    unreachable,
    message,
    press,
    write: (from: number, text: string) => message(from, { text }),
    pressInChannel: (from: number, data: string) => press(from, data, channel),
    post: (text: string) =>
      bot.handleUpdate({
        update_id: ++update,
        channel_post: { message_id: update, date: 1, chat: channel, sender_chat: channel, text },
      }),
    sentTo: (chat: number) =>
      calls
        .filter(
          ({ method, payload }) => method === 'sendMessage' && Number(payload.chat_id) === chat
        )
        .map(({ payload }) => String(payload.text)),
    last: (method: string) => calls.findLast((call) => call.method === method)?.payload,
  };
};
