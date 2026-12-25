jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));
import type { Transformer } from 'grammy';
import type { UserFromGetMe } from 'grammy/types';
import { createPlexBot } from '../src/bot/create-bot';
import { initialRecoveryState } from '../src/domain/recovery-control';
import { buildStore } from './support/present-series';
import { memoryUserAccess } from './support/user-access';

const update = (id: number, action: string) => ({
  update_id: id,
  callback_query: {
    id: String(id),
    chat_instance: 'channel',
    data: `recovery-panel:${action}`,
    from: { id: 7, is_bot: false, first_name: 'Admin' },
    message: {
      message_id: 50,
      date: 1,
      chat: { id: -100, type: 'channel' as const, title: 'HUB' },
      text: 'Panel',
    },
  },
});

it('serializes successive panel clicks and edits the same card without creating requests', async () => {
  let state = initialRecoveryState();
  const events: string[] = [];
  let started!: () => void;
  let release!: () => void;
  const began = new Promise<void>((resolve) => {
    started = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const store = buildStore();
  const bot = createPlexBot({
    token: '1:test',
    botInfo: { id: 1, is_bot: true, first_name: 'Bot', username: 'plex_bot' } as UserFromGetMe,
    logChannel: '-100',
    store,
    access: memoryUserAccess().store,
    recoveryAdapters: {
      store: {
        read: async () => ({ ...state }),
        write: async (next) => {
          state = next;
        },
      },
      panelStore: { read: async () => ({ chatId: '-100', messageId: 50 }), write: jest.fn() },
      scheduler: {
        setEnabled: async (enabled) => {
          events.push(enabled ? 'enable' : 'disable');
          if (enabled) {
            started();
            await gate;
          }
        },
        kick: jest.fn(),
      },
    },
  });
  const transport = async (
    _previous: unknown,
    method: string,
    payload: Record<string, unknown>
  ) => {
    events.push(method);
    const result =
      method === 'getChatMember'
        ? { status: 'administrator', user: { id: 7, is_bot: false, first_name: 'Admin' } }
        : method === 'editMessageText'
          ? {
              message_id: payload.message_id,
              date: 1,
              chat: { id: -100, type: 'channel', title: 'HUB' },
              text: payload.text,
            }
          : true;
    return { ok: true, result };
  };
  bot.api.config.use(transport as unknown as Transformer);
  const first = bot.handleUpdate(update(1, 'start'));
  await began;
  const second = bot.handleUpdate(update(2, 'stop'));
  expect(events.filter((event) => event === 'getChatMember')).toHaveLength(1);
  expect(state.mode).toBe('fast');
  release();
  await Promise.all([first, second]);
  expect(state.mode).toBe('normal');
  expect(events.filter((event) => event === 'editMessageText')).toHaveLength(2);
  expect(events).not.toContain('sendMessage');
  expect(store.getRow).not.toHaveBeenCalled();
  expect(store.saveRequest).not.toHaveBeenCalled();
});
