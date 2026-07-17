import type { BotCommand } from 'grammy/types';

export const telegramCommands: BotCommand[] = [
  { command: 'start', description: 'Crea una nuova richiesta per Plex.' },
  { command: 'richieste', description: 'Elenca le tue richieste e il loro stato.' },
];

interface TelegramCommandRegistrar {
  api: {
    setMyCommands(commands: BotCommand[]): Promise<unknown>;
  };
}

export const registerTelegramCommands = async (bot: TelegramCommandRegistrar): Promise<void> => {
  await bot.api.setMyCommands(telegramCommands);
};
