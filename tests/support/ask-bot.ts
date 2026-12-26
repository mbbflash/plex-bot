import type { Transformer } from 'grammy';
import type { InlineKeyboardButton, BotFullInfo } from 'grammy/types';
import { createPlexBot, type PlexBot } from '../../src/bot/create-bot';
import type { AvailabilityResult } from '../../src/domain/plex-availability';
import type { TitleCatalog, TitleDetails, TitleMatch } from '../../src/domain/title-catalog';
import type { ContentType } from '../../src/domain/content-type';
import { KINDS } from '../../src/bot/ask/texts';
import { BotDatabase, type SqlDatabase } from '../../src/infrastructure/bot-database';
import { SqlRequestStore } from '../../src/infrastructure/sql-request-store';
import { memoryDatabase } from './memory-database';
import { memoryUserAccess } from './user-access';

type Payload = Record<string, unknown>;
interface Sent extends Payload {
  message_id: number;
  chat: { id: number; type: 'private' | 'channel' };
  text: string;
  date: number;
  reply_markup?: { inline_keyboard?: InlineKeyboardButton.CallbackButton[][] };
}

export const LOG = -100;
export const ADMIN = 1;
export const ANNA = 7;
export const BRUNO = 8;

const botInfo = { id: 99, is_bot: true, first_name: 'Bot', username: 'plex_bot' } as BotFullInfo;
const user = (id: number, username: string | undefined) => ({
  id,
  is_bot: false,
  first_name: `Nome${id}`,
  ...(username ? { username } : {}),
});

/** Telegram finto: tiene i messaggi sullo schermo e registra ogni chiamata in uscita. */
const telegram = () => {
  const screen: Sent[] = [];
  const calls: { method: string; payload: Payload }[] = [];
  let ids = 1000;
  const deliver = (payload: Payload): Sent => {
    const chat = Number(payload.chat_id);
    const sent = {
      ...payload,
      message_id: ++ids,
      date: Math.floor(Date.now() / 1000),
      chat: { id: chat, type: chat === LOG ? 'channel' : 'private' },
    } as Sent;
    screen.push(sent);
    return sent;
  };
  const respond = (method: string, payload: Payload): unknown => {
    if (method === 'sendMessage') {
      return deliver(payload);
    }
    if (method === 'editMessageText') {
      const message = screen.find((item) => item.message_id === payload.message_id);
      return Object.assign(message ?? {}, { reply_markup: undefined }, payload);
    }
    return method === 'getChatMember'
      ? { status: payload.user_id === ADMIN ? 'creator' : 'member' }
      : true;
  };
  const transformer = (async (_previous: unknown, method: string, payload: Payload) => {
    calls.push({ method, payload });
    return { ok: true, result: respond(method, payload) };
  }) as unknown as Transformer;
  return { screen, calls, transformer, nextId: () => ++ids };
};

const approved = [ANNA, BRUNO, ADMIN].map((id) => ({
  id: String(id),
  name: `Nome${id}`,
  status: 'approved' as const,
  requestedAt: '2026-12-01T00:00:00.000Z',
}));

const startingWorld = () => ({
  plex: { status: 'absent' } as AvailabilityResult,
  matches: [] as TitleMatch[] | undefined,
  details: undefined as TitleDetails | undefined,
  username: 'anna' as string | undefined,
});

/** Il bot acceso adesso. Uno riavviato conosce soltanto ciò che sta nel database. */
const instance = (sql: SqlDatabase, start: (store: SqlRequestStore) => PlexBot) => {
  const store = () => new SqlRequestStore(new BotDatabase(sql));
  let bot = start(store());
  let latest: Parameters<PlexBot['handleUpdate']>[0];
  return {
    current: () => bot,
    receive: (update: object) => {
      latest = update as typeof latest;
      return bot.handleUpdate(latest);
    },
    /** Telegram riconsegna l'ultimo update, identico, quando non ha avuto risposta. */
    redeliver: async ({ restarted = false } = {}) => {
      bot = restarted ? start(store()) : bot;
      await bot.handleUpdate(latest);
    },
    /** Matteo completa le richieste di Anna. */
    closeRequests: async () => {
      const open = store();
      for (const request of await open.getRowsByUser(ANNA)) {
        await open.updateRequest(request, { status: 'completata' });
      }
    },
  };
};

/** L'ultimo messaggio della chat che mostra quel pulsante. */
const findButton = (screen: Sent[], chat: number, label: string) => {
  const named = (item?: Sent) =>
    item?.reply_markup?.inline_keyboard?.flat().find((button) => button.text === label);
  const message = screen.findLast((item) => item.chat.id === chat && named(item));
  const data = named(message)?.callback_data;
  if (!message || !data) {
    throw new Error(`Nessun pulsante "${label}"`);
  }
  expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
  return { message, data };
};

const catalogSearch = (world: ReturnType<typeof startingWorld>) =>
  jest.fn(async (_text: string, type?: ContentType) =>
    world.matches?.filter((match) => !type || match.ref.type === type)
  );

type Write = (text: string, from?: number, extra?: Payload) => Promise<void>;

const replies = (write: Write, last: (chat: number) => Sent) => {
  /** Risponde all'ultima domanda del bot, come fa Telegram dopo una risposta obbligata. */
  const answer = (text: string, from = ANNA) =>
    write(text, from, { reply_to_message: { text: last(from).text, from: { is_bot: true } } });
  const choose =
    (type: ContentType) =>
    async (title: string, from = ANNA) => {
      await write(KINDS[type], from);
      await answer(title, from);
    };
  return { answer, film: choose('movie'), series: choose('series') };
};

/**
 * Bot completo sopra un archivio in memoria. I messaggi inviati restano su uno schermo finto, così
 * ogni prova legge e tocca esattamente ciò che vedrebbe la persona.
 */
export const askBot = (titles?: TitleCatalog) => {
  const { sql, rows, seed } = memoryDatabase();
  const { screen, calls, transformer, nextId } = telegram();
  const world = startingWorld();
  const access = memoryUserAccess(...approved);
  const find = jest.fn(async () => world.plex);
  const search = catalogSearch(world);
  const { receive, redeliver, closeRequests, current } = instance(sql, (store) => {
    const started = createPlexBot({
      token: '99:test',
      botInfo,
      logChannel: String(LOG),
      store,
      access: access.store,
      plex: { find },
      metadata: { find: async () => ({ status: 'unavailable' }) },
      titles: titles ?? { search, details: async () => world.details },
      simpleFlow: true,
      tvFlowEnabled: true,
    });
    started.api.config.use(transformer);
    return started;
  });
  let update = 0;
  const written = new Map<number, object>();
  const write = async (text: string, from = ANNA, extra: Payload = {}) => {
    const message = {
      message_id: nextId(),
      date: Math.floor(Date.now() / 1000),
      chat: { id: from, type: 'private' as const, first_name: 'x' },
      from: user(from, world.username),
      text,
      ...extra,
    };
    written.set(message.message_id, message);
    await receive({ update_id: ++update, message });
  };
  const last = (chat = ANNA) => screen.findLast((item) => item.chat.id === chat)!;
  const buttons = (chat = ANNA) =>
    (last(chat).reply_markup?.inline_keyboard ?? []).flat().map((button) => button.text);
  const tap = async (label: string, from = ANNA, chat = from) => {
    const { message, data } = findButton(screen, chat, label);
    const reply = (message.reply_parameters as { message_id?: number } | undefined)?.message_id;
    await receive({
      update_id: ++update,
      callback_query: {
        id: `q${update}`,
        from: user(from, world.username),
        chat_instance: 'x',
        data,
        message: { ...message, ...(reply ? { reply_to_message: written.get(reply) } : {}) },
      },
    });
  };
  return {
    get bot() {
      return current();
    },
    redeliver,
    closeRequests,
    world,
    screen,
    calls,
    write,
    ...replies(write, last),
    tap,
    last,
    buttons,
    find,
    search,
    seed,
    get requests() {
      return rows('requests');
    },
    get follows() {
      return rows('series_follows');
    },
  };
};
