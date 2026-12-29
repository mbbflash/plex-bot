import type { BotCommand } from 'grammy/types';
import type { TelegramApi } from './types';

/** Menu ufficiale mostrato da Telegram; deve restare sincronizzato con gli handler. */
export const telegramCommands: BotCommand[] = [
  { command: 'start', description: 'Torna all’inizio e cerca un titolo.' },
  { command: 'richieste', description: 'Guarda che cosa hai chiesto.' },
  { command: 'aiuto', description: 'Qualcosa non funziona o hai un dubbio.' },
  { command: 'credits', description: 'Chi ha fatto il bot e con che cosa.' },
];

export const adminRecoveryCommands: BotCommand[] = [
  { command: 'aperte', description: 'Le richieste e i problemi che aspettano te.' },
  { command: 'cerca', description: 'I film di un attore o di un regista.' },
  { command: 'utenti', description: 'Gestisci chi può usare il bot.' },
  { command: 'limiti', description: 'Quanto resta del piano gratuito di Cloudflare.' },
  { command: 'statistiche', description: 'Chi guarda Plex, quanto e che cosa.' },
  { command: 'recap', description: 'Prepara il recap delle novità su Plex.' },
  { command: 'uscite', description: 'Le serie in uscita nei prossimi sette giorni.' },
  { command: 'tendenze', description: 'I titoli di successo che mancano su Plex.' },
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
