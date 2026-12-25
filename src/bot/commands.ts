import type { BotCommand } from 'grammy/types';
import type { TelegramApi } from './types';

/** Menu ufficiale mostrato da Telegram; deve restare sincronizzato con gli handler. */
export const telegramCommands: BotCommand[] = [
  { command: 'start', description: 'Crea una nuova richiesta per Plex.' },
  { command: 'richieste', description: 'Elenca le tue richieste e il loro stato.' },
  { command: 'matflixstatus', description: 'Verifica se Matflix è raggiungibile.' },
  { command: 'about', description: 'Mostra versione del bot e servizi che usa.' },
];

export const adminRecoveryCommands: BotCommand[] = [
  { command: 'utenti', description: 'Gestisci chi può usare il bot.' },
  { command: 'tmdb', description: 'Attiva o disattiva TMDB.' },
  { command: 'verifica_avvia', description: 'Avvia recupero rapido, circa ogni 30 secondi.' },
  { command: 'verifica_ferma', description: 'Torna al recupero ogni 30 minuti.' },
  { command: 'verifica_stato', description: 'Mostra la modalità di recupero attiva.' },
];

/** Telegram channel chats have no scoped command menu; channel posts still support commands. */
export const registerAdminCommands = async (
  bot: { api: Pick<TelegramApi, 'getChat' | 'setMyCommands'> },
  chatId: string
): Promise<'channel_posts' | 'chat' | 'chat_administrators'> => {
  const chat = await bot.api.getChat(chatId);
  if (chat.type === 'channel') {
    return 'channel_posts';
  }
  const type = chat.type === 'private' ? 'chat' : 'chat_administrators';
  await bot.api.setMyCommands([...telegramCommands, ...adminRecoveryCommands], {
    scope: { type, chat_id: chatId },
  });
  return type;
};

interface TelegramCommandRegistrar {
  api: {
    setMyCommands(commands: BotCommand[]): Promise<unknown>;
  };
}

/** Registra l'intero menu con una singola chiamata idempotente alle API Telegram. */
export const registerTelegramCommands = async (bot: TelegramCommandRegistrar): Promise<void> => {
  await bot.api.setMyCommands(telegramCommands);
};
