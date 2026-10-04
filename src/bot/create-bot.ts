import { Bot } from 'grammy';
import { serializeBotUpdate } from '../domain/serial-queue';
import { recoverRequestLogs } from './request-log-delivery';
import type { UserFromGetMe } from 'grammy/types';
import { SheetRequestStore, RequestStore } from '../infrastructure/sheet-request-store';
import { registerTelegramCommands } from './commands';
import { createCallbackQueryHandler } from './handlers/callback-query-handler';
import { createMessageHandler } from './handlers/message-handler';
import type { HandlerDependencies } from './types';

interface BotOptions extends Omit<HandlerDependencies, 'api' | 'store'> {
  token: string;
  botInfo?: UserFromGetMe;
  store?: RequestStore;
}

/** Costruisce il bot e collega gli adapter esterni ai due handler applicativi. */
export type PlexBot = Bot & { recoverLogs(): Promise<void> };

export const createPlexBot = ({ token, botInfo, store, ...options }: BotOptions): PlexBot => {
  const bot = new Bot(token, { botInfo });
  // Lo store può essere sostituito dai test senza inizializzare Google Sheets.
  const dependencies = { ...options, api: bot.api, store: store ?? new SheetRequestStore() };

  const handleMessage = createMessageHandler(dependencies);
  const handleCallbackQuery = createCallbackQueryHandler(dependencies);
  bot.catch((error) => console.error(error));
  bot.use((_context, next) => serializeBotUpdate(next));
  bot.on('message', async (context) => handleMessage(context.message));
  bot.on('callback_query', async (context) => handleCallbackQuery(context.callbackQuery));
  return Object.assign(bot, {
    recoverLogs: () => serializeBotUpdate(() => recoverRequestLogs(dependencies)),
  });
};

/** Avvia la modalità locale long-polling dopo aver sincronizzato il menu. */
export const startPolling = async (bot: Bot): Promise<void> => {
  await registerTelegramCommands(bot);
  await bot.start();
};
