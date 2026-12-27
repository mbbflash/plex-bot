import type { CallbackQuery } from 'grammy/types';
import { RecoveryPanel } from '../src/bot/recovery-panel';
import { RecoveryControl } from '../src/bot/recovery-control';
import { initialRecoveryState } from '../src/domain/recovery-control';
import { handleRecoveryPanelCallback } from '../src/bot/handlers/recovery-panel-handler';
import { createCallbackQueryHandler } from '../src/bot/handlers/callback-query-handler';
import type { HandlerDependencies, TelegramApi } from '../src/bot/types';
import { buildStore } from './support/present-series';

const setup = (chatId = '-100') => {
  let state = initialRecoveryState();
  const api = {
    getChat: jest.fn(async () => ({ id: -100 })),
    getChatMember: jest.fn(async () => ({ status: 'administrator' })),
    answerCallbackQuery: jest.fn(),
    sendMessage: jest.fn(),
    editMessageText: jest.fn(),
  };
  const controlStore = {
    read: jest.fn(async () => ({ ...state })),
    write: jest.fn(async (next: typeof state) => {
      state = next;
    }),
  };
  const panelStore = {
    read: jest.fn(async () => ({ chatId: '-100', messageId: 50 })),
    write: jest.fn(),
  };
  const panel = new RecoveryPanel(
    api as unknown as TelegramApi,
    panelStore,
    chatId,
    async () => (await controlStore.read()).mode
  );
  const scheduler = { setEnabled: jest.fn(), kick: jest.fn() };
  const recovery = new RecoveryControl(
    { store: controlStore, scheduler, updatePanel: (mode) => panel.sync(mode) },
    async () => {}
  );
  const dependencies: HandlerDependencies = {
    api: api as unknown as TelegramApi,
    store: buildStore(),
    logChannel: chatId,
    recovery,
    recoveryPanel: panel,
  };
  const query = {
    id: 'callback-1',
    chat_instance: 'channel',
    data: 'recovery-panel:start',
    from: { id: 7, is_bot: false, first_name: 'Admin' },
    message: {
      message_id: 50,
      date: 1,
      chat: { id: -100, type: 'channel', title: 'HUB' },
      text: 'Old display',
    },
  } as CallbackQuery;
  return { dependencies, query, api, controlStore, panelStore, scheduler, state: () => state };
};

it('routes canonical admin actions before ordinary request callbacks and edits the same card', async () => {
  const test = setup();
  await createCallbackQueryHandler(test.dependencies)(test.query);
  expect(test.state().mode).toBe('fast');
  expect(test.api.answerCallbackQuery).toHaveBeenCalledTimes(1);
  expect(test.api.editMessageText).toHaveBeenLastCalledWith(
    '-100',
    50,
    expect.stringContaining('Modalità rapida attiva'),
    expect.anything()
  );
  expect(test.dependencies.store.getRow).not.toHaveBeenCalled();
  expect(test.api.sendMessage).not.toHaveBeenCalled();
  await handleRecoveryPanelCallback(
    { ...test.query, data: 'recovery-panel:stop' },
    test.dependencies
  );
  expect(test.state().mode).toBe('normal');
  expect(test.api.editMessageText).toHaveBeenLastCalledWith(
    '-100',
    50,
    expect.stringContaining('Modalità normale'),
    expect.anything()
  );
});

it('routes admin callbacks using canonical identity when configuration uses a channel name', async () => {
  const test = setup('@hub_requests');
  await createCallbackQueryHandler(test.dependencies)(test.query);
  expect(test.state().mode).toBe('fast');
  expect(test.api.getChat).toHaveBeenCalledTimes(1);
  expect(test.api.getChat).toHaveBeenCalledWith('@hub_requests');
  expect(test.dependencies.store.getRow).not.toHaveBeenCalled();
});

it('refreshes persisted mode and reconciles the alarm without sending another post', async () => {
  const test = setup();
  await handleRecoveryPanelCallback(
    { ...test.query, data: 'recovery-panel:refresh' },
    test.dependencies
  );
  expect(test.controlStore.write).not.toHaveBeenCalled();
  expect(test.scheduler.setEnabled).toHaveBeenCalledWith(false);
  expect(test.api.editMessageText).toHaveBeenCalledTimes(1);
  expect(test.api.sendMessage).not.toHaveBeenCalled();
});

it.each(['member', 'left', 'restricted'])(
  'rejects a current %s without reading mode',
  async (status) => {
    const test = setup();
    test.api.getChatMember.mockResolvedValueOnce({ status });
    await handleRecoveryPanelCallback(test.query, test.dependencies);
    expect(test.panelStore.read).not.toHaveBeenCalled();
    expect(test.controlStore.read).not.toHaveBeenCalled();
    expect(test.scheduler.setEnabled).not.toHaveBeenCalled();
    expect(test.api.answerCallbackQuery).toHaveBeenCalledWith(
      test.query.id,
      expect.objectContaining({ show_alert: true })
    );
  }
);

it('accepts the channel creator', async () => {
  const test = setup();
  test.api.getChatMember.mockResolvedValueOnce({ status: 'creator' });
  await handleRecoveryPanelCallback(test.query, test.dependencies);
  expect(test.state().mode).toBe('fast');
});

it('rejects stale or copied references before reading recovery mode', async () => {
  const test = setup();
  const message = { ...test.query.message!, message_id: 99 };
  await handleRecoveryPanelCallback({ ...test.query, message } as CallbackQuery, test.dependencies);
  expect(test.controlStore.read).not.toHaveBeenCalled();
  expect(test.api.editMessageText).not.toHaveBeenCalled();
});

it('rejects other chats, bot actors, missing messages and unknown actions', async () => {
  const variants = [
    (query: CallbackQuery) => ({
      ...query,
      message: { ...query.message!, chat: { id: -200, type: 'channel', title: 'Other' } },
    }),
    (query: CallbackQuery) => ({ ...query, from: { ...query.from, is_bot: true } }),
    (query: CallbackQuery) => ({ ...query, message: undefined }),
    (query: CallbackQuery) => ({ ...query, data: 'recovery-panel:invalid' }),
  ];
  for (const variant of variants) {
    const test = setup();
    await handleRecoveryPanelCallback(variant(test.query) as CallbackQuery, test.dependencies);
    expect(test.api.getChatMember).not.toHaveBeenCalled();
    expect(test.controlStore.read).not.toHaveBeenCalled();
  }
});

it.each(['authorization', 'reference'])('fails closed on %s lookup failure', async (boundary) => {
  const test = setup();
  (boundary === 'authorization'
    ? test.api.getChatMember
    : test.panelStore.read
  ).mockRejectedValueOnce(new Error('unavailable'));
  await handleRecoveryPanelCallback(test.query, test.dependencies);
  expect(test.controlStore.read).not.toHaveBeenCalled();
  expect(test.scheduler.setEnabled).not.toHaveBeenCalled();
});

it('retains persisted mode and shows a warning if alarm synchronization fails', async () => {
  const test = setup();
  test.scheduler.setEnabled.mockRejectedValueOnce(new Error('Alarm unavailable'));
  await handleRecoveryPanelCallback(test.query, test.dependencies);
  expect(test.state().mode).toBe('fast');
  expect(test.api.editMessageText).toHaveBeenLastCalledWith(
    '-100',
    50,
    expect.stringContaining('⚠️ Sincronizzazione incompleta'),
    expect.anything()
  );
  expect(test.api.answerCallbackQuery).toHaveBeenCalledTimes(1);
  expect(test.api.sendMessage).not.toHaveBeenCalled();
});

it('ignores unrelated request callbacks', async () => {
  const test = setup();
  expect(
    await handleRecoveryPanelCallback({ ...test.query, data: 'success request' }, test.dependencies)
  ).toBe(false);
  expect(test.api.answerCallbackQuery).not.toHaveBeenCalled();
});
