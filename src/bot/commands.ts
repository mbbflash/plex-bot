import type { BotCommand } from 'grammy/types';

/** Menu ufficiale mostrato da Telegram; deve restare sincronizzato con gli handler. */
export const telegramCommands: BotCommand[] = [
  { command: 'start', description: 'Crea una nuova richiesta per Plex.' },
  { command: 'richieste', description: 'Elenca le tue richieste e il loro stato.' },
  { command: 'matflixstatus', description: 'Verifica se Matflix è raggiungibile.' },
  { command: 'about', description: 'Mostra versione e data di rilascio del bot.' },
];

interface TelegramCommandRegistrar {
  api: {
    setMyCommands(commands: BotCommand[]): Promise<unknown>;
  };
}

/** Registra l'intero menu con una singola chiamata idempotente alle API Telegram. */
export const registerTelegramCommands = async (bot: TelegramCommandRegistrar): Promise<void> => {
  await bot.api.setMyCommands(telegramCommands);
};
