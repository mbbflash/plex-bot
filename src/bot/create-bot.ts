import { Bot } from 'grammy';
import { SheetRequestStore, RequestStore } from '../infrastructure/sheet-request-store';
import { createCallbackQueryHandler } from './handlers/callback-query-handler';
import { createMessageHandler } from './handlers/message-handler';

interface BotOptions {
  token: string;
  logChannel: string;
  timeFormat: string;
  store?: RequestStore;
}

export const createPlexBot = (options: BotOptions): Bot => {
  const bot = new Bot(options.token);
  const dependencies = {
    api: bot.api,
    store: options.store ?? new SheetRequestStore(),
    logChannel: options.logChannel,
    timeFormat: options.timeFormat,
  };

  const handleMessage = createMessageHandler(dependencies);
  const handleCallbackQuery = createCallbackQueryHandler(dependencies);
  bot.catch((error) => console.error(error));
  bot.on('message', async (context) => handleMessage(context.message));
  bot.on('callback_query', async (context) => handleCallbackQuery(context.callbackQuery));
  return bot;
};

export const startPolling = async (bot: Bot): Promise<void> => {
  await bot.api.setMyCommands([
    { command: 'start', description: 'Crea una nuova richiesta per Plex.' },
    { command: 'richieste', description: 'Elenca le tue richieste e il loro stato.' },
  ]);
  await bot.start();
};
