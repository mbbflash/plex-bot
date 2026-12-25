import type { Transformer } from 'grammy';
import type { InlineKeyboardButton, UserFromGetMe } from 'grammy/types';
import { createPlexBot } from '../../src/bot/create-bot';
import type { AvailabilityResult } from '../../src/domain/plex-availability';
import type { TitleDetails, TitleMatch } from '../../src/domain/title-catalog';
import { SheetRequestStore } from '../../src/infrastructure/sheet-request-store';
import { sheetMemory } from './sheet-memory';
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

const botInfo = { id: 99, is_bot: true, first_name: 'Bot', username: 'plex_bot' } as UserFromGetMe;
const headers = [
  'episode_goals',
  'legacy_verification',
  'season_intents',
  'action_ids',
  'log_coverage',
  'log_observed_at',
  'delivery_status',
];

const user = (id: number, username: string | undefined) => ({
  id,
  is_bot: false,
  first_name: `Nome${id}`,
  ...(username ? { username } : {}),
});

const stateSheet = () => {
  const rows: Payload[] = [];
  return {
    headerValues: ['id', 'payload'],
    loadHeaderRow: async () => {},
    getRows: async () =>
      rows.map((row) => ({
        get: (key: string) => row[key],
        assign: (update: Payload) => Object.assign(row, update),
        save: async () => {},
      })),
    addRow: async (row: Payload) => void rows.push(row),
  };
};

const storage = () => {
  const { doc, raw, requestSheet, follows } = sheetMemory();
  requestSheet.headerValues.push(...headers);
  Object.assign(raw.sheetsByTitle, {
    content_issues: stateSheet(),
    series_request_batches: stateSheet(),
  });
  return { doc, requests: requestSheet.data, follows: follows.data };
};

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

/**
 * Bot completo sopra un archivio in memoria. I messaggi inviati restano su uno schermo finto, così
 * ogni prova legge e tocca esattamente ciò che vedrebbe la persona.
 */
export const askBot = () => {
  const { doc, requests, follows } = storage();
  const { screen, calls, transformer, nextId } = telegram();
  const world = startingWorld();
  const access = memoryUserAccess(...approved);
  const find = jest.fn(async () => world.plex);
  const search = jest.fn(async (_text: string) => world.matches);
  const bot = createPlexBot({
    token: '99:test',
    botInfo,
    logChannel: String(LOG),
    store: new SheetRequestStore(doc),
    access: access.store,
    plex: { find },
    metadata: { find: async () => ({ status: 'unavailable' }) },
    titles: { search, details: async () => world.details },
    simpleFlow: true,
    tvFlowEnabled: true,
  });
  bot.api.config.use(transformer);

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
    await bot.handleUpdate({ update_id: ++update, message } as Parameters<
      typeof bot.handleUpdate
    >[0]);
  };
  const last = (chat = ANNA) => screen.findLast((item) => item.chat.id === chat)!;
  const buttons = (chat = ANNA) =>
    (last(chat).reply_markup?.inline_keyboard ?? []).flat().map((button) => button.text);
  const tap = async (label: string, from = ANNA, chat = from) => {
    const message = screen.findLast(
      (item) =>
        item.chat.id === chat &&
        item.reply_markup?.inline_keyboard?.flat().some((button) => button.text === label)
    );
    const data = message?.reply_markup?.inline_keyboard
      ?.flat()
      .find((button) => button.text === label)?.callback_data;
    if (!message || !data) {
      throw new Error(`Nessun pulsante "${label}"`);
    }
    expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    const reply = (message.reply_parameters as { message_id?: number } | undefined)?.message_id;
    await bot.handleUpdate({
      update_id: ++update,
      callback_query: {
        id: `q${update}`,
        from: user(from, world.username),
        chat_instance: 'x',
        data,
        message: { ...message, ...(reply ? { reply_to_message: written.get(reply) } : {}) },
      },
    } as Parameters<typeof bot.handleUpdate>[0]);
  };
  return {
    bot,
    world,
    screen,
    calls,
    write,
    tap,
    last,
    buttons,
    find,
    search,
    requests,
    follows,
  };
};
