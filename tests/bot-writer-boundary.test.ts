jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));

import { createPlexBot } from '../src/bot/create-bot';
import type { Transformer } from 'grammy';
import type { UserFromGetMe } from 'grammy/types';
import { buildStore } from './support/present-series';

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
