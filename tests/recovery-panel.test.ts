import { RecoveryPanel, recoveryPanelContent } from '../src/bot/recovery-panel';
import type { RecoveryPanelReference } from '../src/domain/recovery-panel';
import type { TelegramApi } from '../src/bot/types';

const setup = (initial?: RecoveryPanelReference) => {
  let reference = initial;
  const actions: string[] = [];
  const store = {
    read: jest.fn(async () => reference),
    write: jest.fn(async (next: RecoveryPanelReference) => {
      actions.push('save');
      reference = next;
    }),
  };
  const api = {
    getChat: jest.fn(async () => ({ id: -100 })),
    sendMessage: jest.fn(async () => {
      actions.push('send');
      return { message_id: 10, chat: { id: -100 } };
    }),
    editMessageText: jest.fn(async () => {
      actions.push('edit');
    }),
  };
  const mode = jest.fn(async () => 'normal' as const);
  const panel = (chatId = '-100') =>
    new RecoveryPanel(api as unknown as TelegramApi, store, chatId, mode);
  return { panel, store, api, mode, actions, reference: () => reference };
};

it('publishes an inert message before persistence and updates the same card across cold starts', async () => {
  const test = setup();
  await test.panel().sync();
  expect(test.actions).toEqual(['send', 'save', 'edit']);
  expect(test.api.sendMessage).toHaveBeenCalledWith('-100', recoveryPanelContent('normal').text, {
    entities: recoveryPanelContent('normal').entities,
  });
  await test.panel().sync('fast');
  expect(test.api.sendMessage).toHaveBeenCalledTimes(1);
  expect(test.api.editMessageText).toHaveBeenLastCalledWith(
    '-100',
    10,
    recoveryPanelContent('fast').text,
    {
      entities: [{ type: 'bold', offset: 0, length: 28 }],
      reply_markup: recoveryPanelContent('fast').reply_markup,
    }
  );
});

it.each(['@hub_requests', ' -100\n'])(
  'persists canonical Telegram identity for configured %j',
  async (chatId) => {
    const test = setup();
    const panel = test.panel(chatId);
    await panel.sync();
    expect(test.reference()).toEqual({ chatId: '-100', messageId: 10 });
    expect(test.api.sendMessage).toHaveBeenCalledWith('-100', expect.any(String), {
      entities: expect.any(Array),
    });
    expect(await panel.isCurrent('-100', 10)).toBe(true);
    expect(await panel.isConfiguredChat('-200')).toBe(false);
    expect(test.api.getChat).toHaveBeenCalledTimes(chatId.startsWith('@') ? 1 : 0);
  }
);

it('fails closed when resolving a configured channel fails', async () => {
  const test = setup();
  test.api.getChat.mockRejectedValueOnce({
    description: 'Bad Request: chat not found',
    error_code: 400,
  });
  await expect(test.panel('@missing').sync()).rejects.toThrow('CHAT_NOT_FOUND');
  expect(test.api.sendMessage).not.toHaveBeenCalled();
  expect(test.store.write).not.toHaveBeenCalled();
});

it('leaves an unassociated publication without buttons if persistence fails', async () => {
  const test = setup();
  test.store.write.mockRejectedValueOnce(new Error('Sheet unavailable'));
  await expect(test.panel().sync()).rejects.toThrow();
  expect(test.api.editMessageText).not.toHaveBeenCalled();
  expect(test.reference()).toBeUndefined();
});

it('retains a saved reference if activation fails and retries it without another send', async () => {
  const test = setup();
  test.api.editMessageText.mockRejectedValueOnce({ description: 'Telegram unavailable' });
  await expect(test.panel().sync()).rejects.toBeDefined();
  expect(test.reference()).toEqual({ chatId: '-100', messageId: 10 });
  await test.panel().sync();
  expect(test.api.sendMessage).toHaveBeenCalledTimes(1);
});

it('recreates only confirmed deleted messages and invalidates old callback identity', async () => {
  const test = setup({ chatId: '-100', messageId: 5 });
  test.api.editMessageText.mockRejectedValueOnce({
    description: 'Bad Request: message to edit not found',
  });
  await test.panel().sync('fast');
  expect(test.actions).toEqual(['send', 'save', 'edit']);
  expect(await test.panel().isCurrent('-100', 5)).toBe(false);
  expect(await test.panel().isCurrent('-100', 10)).toBe(true);
  expect(await test.panel().isCurrent('-200', 10)).toBe(false);
});

it.each(['Forbidden: bot is not an administrator', 'network timeout'])(
  'does not resend on %s',
  async (description) => {
    const test = setup({ chatId: '-100', messageId: 5 });
    test.api.editMessageText.mockRejectedValueOnce({ description });
    await expect(test.panel().sync()).rejects.toThrow('Recovery panel edit failed');
    expect(test.api.sendMessage).not.toHaveBeenCalled();
  }
);

it('treats not-modified as successful verification without a new post', async () => {
  const test = setup({ chatId: '-100', messageId: 5 });
  test.api.editMessageText.mockRejectedValueOnce({
    description: 'Bad Request: message is not modified',
  });
  expect(await test.panel().verify()).toEqual({ chatId: '-100', messageId: 5 });
  expect(test.api.sendMessage).not.toHaveBeenCalled();
});

it('verification never creates a missing card and refuses a reference in another chat', async () => {
  const missing = setup();
  await expect(missing.panel().verify()).rejects.toThrow('Missing');
  expect(missing.api.sendMessage).not.toHaveBeenCalled();
  const wrong = setup({ chatId: '-200', messageId: 5 });
  await expect(wrong.panel().sync()).rejects.toThrow('CHAT_MISMATCH');
  expect(wrong.api.sendMessage).not.toHaveBeenCalled();
  expect(wrong.api.editMessageText).not.toHaveBeenCalled();
});

it('renders matching action buttons and a visible synchronization warning', () => {
  expect(recoveryPanelContent('normal').reply_markup.inline_keyboard[0][0]).toEqual({
    text: '▶️ Avvia verifica rapida',
    callback_data: 'recovery-panel:start',
  });
  expect(recoveryPanelContent('fast', '⚠️ Riprova').text).toContain('⚠️ Riprova');
  expect(recoveryPanelContent('fast').reply_markup.inline_keyboard[0][0]).toEqual({
    text: '⏹ Ferma verifica rapida',
    callback_data: 'recovery-panel:stop',
  });
});
