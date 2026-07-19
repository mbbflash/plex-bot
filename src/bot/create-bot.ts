import { Bot } from 'grammy';
import type { UserFromGetMe } from 'grammy/types';
import { SheetRequestStore, RequestStore } from '../infrastructure/sheet-request-store';
import { registerTelegramCommands } from './commands';
import { createCallbackQueryHandler } from './handlers/callback-query-handler';
import { createMessageHandler } from './handlers/message-handler';
import type { PlexAvailability } from '../domain/plex-availability';
import type { LocalizedMetadataProvider } from '../domain/content-metadata';
import type { PlexServerStatus } from '../domain/plex-server-status';

interface BotOptions {
  token: string;
  botInfo?: UserFromGetMe;
  logChannel: string;
  store?: RequestStore;
  plex?: PlexAvailability;
  plexStatus?: PlexServerStatus;
  metadata?: LocalizedMetadataProvider;
}

/** Costruisce il bot e collega gli adapter esterni ai due handler applicativi. */
export const createPlexBot = (options: BotOptions): Bot => {
  const bot = new Bot(options.token, { botInfo: options.botInfo });
  // Lo store può essere sostituito dai test senza inizializzare Google Sheets.
  const dependencies = {
    api: bot.api,
    store: options.store ?? new SheetRequestStore(),
    logChannel: options.logChannel,
    plex: options.plex,
    plexStatus: options.plexStatus,
    metadata: options.metadata,
  };

  const handleMessage = createMessageHandler(dependencies);
  const handleCallbackQuery = createCallbackQueryHandler(dependencies);
  bot.catch((error) => console.error(error));
  bot.on('message', async (context) => handleMessage(context.message));
  bot.on('callback_query', async (context) => handleCallbackQuery(context.callbackQuery));
  return bot;
};

/** Avvia la modalità locale long-polling dopo aver sincronizzato il menu. */
export const startPolling = async (bot: Bot): Promise<void> => {
  await registerTelegramCommands(bot);
  await bot.start();
};
