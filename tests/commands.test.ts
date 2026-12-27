import {
  adminRecoveryCommands,
  registerAdminCommands,
  registerTelegramCommands,
  telegramCommands,
} from '../src/bot/commands';

it('registers the complete Telegram command menu', async () => {
  const setMyCommands = jest.fn().mockResolvedValue(true);

  await registerTelegramCommands({ api: { setMyCommands } });

  expect(setMyCommands).toHaveBeenCalledWith(telegramCommands);
  expect(telegramCommands).toEqual([
    { command: 'start', description: 'Torna all’inizio e cerca un titolo.' },
    { command: 'richieste', description: 'Guarda che cosa hai chiesto.' },
    { command: 'aiuto', description: 'Qualcosa non funziona o hai un dubbio.' },
    { command: 'credits', description: 'Chi ha fatto il bot e con che cosa.' },
  ]);
});

it('registers recovery commands only for administrators of the configured group', async () => {
  const bot = {
    api: { getChat: jest.fn().mockResolvedValue({ type: 'supergroup' }), setMyCommands: jest.fn() },
  };
  await registerAdminCommands(bot, '-100');
  expect(bot.api.setMyCommands).toHaveBeenCalledWith(
    [...telegramCommands, ...adminRecoveryCommands],
    { scope: { type: 'chat_administrators', chat_id: '-100' } }
  );
  expect(telegramCommands.some((entry) => entry.command.startsWith('verifica_'))).toBe(false);
});

it('does not ask Telegram to register an unsupported channel menu', async () => {
  const bot = {
    api: { getChat: jest.fn().mockResolvedValue({ type: 'channel' }), setMyCommands: jest.fn() },
  };
  expect(await registerAdminCommands(bot, '-100')).toBe('channel_posts');
  expect(bot.api.setMyCommands).not.toHaveBeenCalled();
});
