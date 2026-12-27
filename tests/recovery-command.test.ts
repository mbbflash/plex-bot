import type { Message } from 'grammy/types';
import { handleRecoveryCommand } from '../src/bot/handlers/recovery-command-handler';
import type { HandlerDependencies } from '../src/bot/types';

const message = (text: string, overrides: object = {}): Message =>
  ({
    text,
    chat: { id: -100, type: 'supergroup' },
    from: { id: 7, is_bot: false },
    ...overrides,
  }) as Message;

const setup = () => {
  const recovery = {
    start: jest.fn(),
    stop: jest.fn(),
    status: jest.fn().mockResolvedValue('status'),
  };
  const api = {
    getChatMember: jest.fn().mockResolvedValue({ status: 'administrator' }),
    getMe: jest.fn().mockResolvedValue({ username: 'plex_bot' }),
    sendMessage: jest.fn(),
  };
  const dependencies = {
    recovery,
    api,
    store: {},
    logChannel: '-100',
  } as unknown as HandlerDependencies;
  return { recovery, api, dependencies, message };
};

it.each([
  ['/verifica_avvia', 'start'],
  ['/VERIFICA_FERMA@plex_bot', 'stop'],
  ['/verifica_stato', 'status'],
])('accepts authorized admin command %s', async (command, action) => {
  const test = setup();
  await handleRecoveryCommand(test.message(command), test.dependencies);
  expect(test.recovery[action as keyof typeof test.recovery]).toHaveBeenCalled();
  expect(test.api.sendMessage).toHaveBeenCalledWith(-100, 'status', {
    entities: [{ type: 'bold', offset: 0, length: 6 }],
  });
});

it('does not expose controls outside the admin chat', async () => {
  const test = setup();
  await handleRecoveryCommand(
    test.message('/verifica_avvia', { chat: { id: 10, type: 'private' } }),
    test.dependencies
  );
  expect(test.api.getChatMember).not.toHaveBeenCalled();
  expect(test.recovery.start).not.toHaveBeenCalled();
  expect(test.api.sendMessage).not.toHaveBeenCalled();
});

it.each(['member', 'restricted', 'left'])('rejects admin-chat member status %s', async (status) => {
  const test = setup();
  test.api.getChatMember.mockResolvedValue({ status });
  await handleRecoveryCommand(test.message('/verifica_avvia'), test.dependencies);
  expect(test.recovery.start).not.toHaveBeenCalled();
  expect(test.recovery.status).not.toHaveBeenCalled();
});

it('fails closed if Telegram authorization cannot be checked', async () => {
  const test = setup();
  test.api.getChatMember.mockRejectedValue(new Error('Telegram unavailable'));
  await handleRecoveryCommand(test.message('/verifica_avvia'), test.dependencies);
  expect(test.recovery.start).not.toHaveBeenCalled();
});

it('ignores commands addressed to a different bot', async () => {
  const test = setup();
  await handleRecoveryCommand(test.message('/verifica_avvia@another_bot'), test.dependencies);
  expect(test.recovery.start).not.toHaveBeenCalled();
});

it.each(['channel', 'supergroup'])(
  'accepts matching admin sender-chat posts in %s',
  async (type) => {
    const test = setup();
    await handleRecoveryCommand(
      test.message('/verifica_avvia', {
        chat: { id: -100, type },
        sender_chat: { id: -100, type },
        from: { id: 1, is_bot: true },
      }),
      test.dependencies
    );
    expect(test.recovery.start).toHaveBeenCalled();
    expect(test.api.getChatMember).not.toHaveBeenCalled();
  }
);

it('reports partial control failure rather than announcing activation', async () => {
  const test = setup();
  test.recovery.start.mockRejectedValue(new Error('Alarm denied'));
  await handleRecoveryCommand(test.message('/verifica_avvia'), test.dependencies);
  expect(test.api.sendMessage).toHaveBeenCalledWith(
    -100,
    expect.stringContaining('Non ho completato'),
    { entities: undefined }
  );
  expect(test.recovery.status).not.toHaveBeenCalled();
});
