jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));

import { createPlexBot } from '../src/bot/create-bot';
import type { Transformer } from 'grammy';
import type { UserFromGetMe } from 'grammy/types';
import { buildStore } from './support/present-series';
import { accessUser, memoryUserAccess } from './support/user-access';

const update = (id: number) => ({
  update_id: id,
  message: {
    message_id: id,
    date: 1,
    chat: { id: 10, type: 'private' as const, first_name: 'Alice' },
    from: { id: 7, is_bot: false, first_name: 'Alice' },
    text: '/start',
  },
});

it('wires backlog inspection into automatic fast recovery stop', async () => {
  const store = buildStore();
  store.getRecoverableRequests = jest.fn(async () => []);
  store.hasPendingRecovery = jest.fn(async () => false);
  let state = { mode: 'fast' as 'fast' | 'normal', startedAt: 0, lastTickAt: 0 };
  const scheduler = { setEnabled: jest.fn(), kick: jest.fn() };
  const bot = createPlexBot({
    token: '1:test',
    logChannel: '-100',
    access: memoryUserAccess(accessUser('7')).store,
    store,
    recoveryAdapters: {
      store: {
        read: async () => ({ ...state }),
        write: async (next) => {
          state = next;
        },
      },
      scheduler,
    },
  });
  const time = Date.now();
  await bot.fastRecovery({
    task: 'fast-recover-request-logs',
    time: new Date(time).toISOString(),
    tick: Math.floor(time / 30_000),
  });
  expect(store.hasPendingRecovery).toHaveBeenCalledTimes(1);
  expect(state.mode).toBe('normal');
  expect(scheduler.setEnabled).toHaveBeenCalledWith(false);
});

it('queues fast recovery behind an ongoing Telegram update before reading control state', async () => {
  const events: string[] = [];
  const store = buildStore();
  store.getRecoverableRequests = jest.fn(async () => {
    events.push('recover');
    return [];
  });
  const controlStore = {
    read: jest.fn(async () => {
      events.push('control');
      return { mode: 'fast' as const, startedAt: 0, lastTickAt: 0 };
    }),
    write: jest.fn(),
  };
  const bot = createPlexBot({
    token: '1:test',
    botInfo: { id: 1, is_bot: true, first_name: 'Bot', username: 'plex_bot' } as UserFromGetMe,
    logChannel: '-100',
    access: memoryUserAccess(accessUser('7')).store,
    store,
    recoveryAdapters: {
      store: controlStore,
      scheduler: { setEnabled: jest.fn(), kick: jest.fn() },
    },
  });
  let started!: () => void;
  let release!: () => void;
  const began = new Promise<void>((resolve) => {
    started = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const transport = async () => {
    events.push('send');
    started();
    await gate;
    return {
      ok: true,
      result: { message_id: 50, date: 1, chat: { id: 10, type: 'private' }, text: 'Sent' },
    };
  };
  bot.api.config.use(transport as unknown as Transformer);
  const ongoing = bot.handleUpdate(update(1));
  await began;
  const time = Date.now();
  const recovery = bot.fastRecovery({
    task: 'fast-recover-request-logs',
    time: new Date(time).toISOString(),
    tick: Math.floor(time / 30_000),
  });
  expect(controlStore.read).not.toHaveBeenCalled();
  release();
  await Promise.all([ongoing, recovery]);
  expect(events).toEqual(['send', 'control', 'recover']);
});

it('routes admin channel posts through recovery command handling', async () => {
  const read = jest.fn(async () => ({ mode: 'normal' as const, startedAt: 0, lastTickAt: 0 }));
  const bot = createPlexBot({
    token: '1:test',
    botInfo: { id: 1, is_bot: true, first_name: 'Bot', username: 'plex_bot' } as UserFromGetMe,
    logChannel: '-100',
    access: memoryUserAccess(accessUser('7')).store,
    store: buildStore(),
    recoveryAdapters: {
      store: { read, write: jest.fn() },
      scheduler: { setEnabled: jest.fn(), kick: jest.fn() },
    },
  });
  const send = jest.fn(async () => ({
    ok: true,
    result: { message_id: 50, date: 1, chat: { id: -100, type: 'channel' }, text: 'Sent' },
  }));
  bot.api.config.use(send as unknown as Transformer);
  await bot.handleUpdate({
    update_id: 1,
    channel_post: {
      message_id: 1,
      date: 1,
      chat: { id: -100, type: 'channel', title: 'Admin' },
      sender_chat: { id: -100, type: 'channel', title: 'Admin' },
      text: '/verifica_stato',
    },
  });
  expect(read).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    expect.any(Function),
    'sendMessage',
    expect.objectContaining({ text: expect.stringContaining('30 minuti') }),
    undefined
  );
});

it('runs scheduled recovery and Telegram middleware through the same writer queue', async () => {
  const events: string[] = [];
  const store = buildStore();
  store.getRecoverableRequests = jest.fn(async () => {
    events.push('recover');
    return [];
  });
  const bot = createPlexBot({
    token: '1:test',
    botInfo: { id: 1, is_bot: true, first_name: 'Bot', username: 'plex_bot' } as UserFromGetMe,
    logChannel: '-100',
    access: memoryUserAccess(accessUser('7')).store,
    store,
  });
  let started!: () => void;
  let release!: () => void;
  const began = new Promise<void>((resolve) => {
    started = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const transport = async () => {
    events.push('send');
    if (events.length === 1) {
      started();
      await gate;
    }
    return {
      ok: true,
      result: { message_id: 50, date: 1, chat: { id: 10, type: 'private' }, text: 'Sent' },
    };
  };
  bot.api.config.use(transport as unknown as Transformer);
  const first = bot.handleUpdate(update(1));
  await began;
  const recovery = bot.recoverLogs();
  const second = bot.handleUpdate(update(2));
  expect(events).toEqual(['send']);
  release();
  await Promise.all([first, recovery, second]);
  expect(events).toEqual(['send', 'recover', 'send']);
});
