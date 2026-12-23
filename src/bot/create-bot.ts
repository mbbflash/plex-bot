import { Bot } from 'grammy';
import { serializeBotUpdate } from '../domain/serial-queue';
import { recoverRequestLogs } from './request-log-delivery';
import type { UserFromGetMe } from 'grammy/types';
import { SheetRequestStore } from '../infrastructure/sheet-request-store';
import { withStoreReads, type RequestStore } from '../infrastructure/request-store';
import { registerAdminCommands, registerTelegramCommands } from './commands';
import { createCallbackQueryHandler } from './handlers/callback-query-handler';
import { createMessageHandler } from './handlers/message-handler';
import type { HandlerDependencies } from './types';
import { RecoveryControl, type RecoveryAdapters } from './recovery-control';
import type { FastRecoveryTick } from '../domain/recovery-control';
import { handleRecoveryCommand } from './handlers/recovery-command-handler';
import { handleResendCommand } from './handlers/resend-command-handler';
import { RecoveryPanel } from './recovery-panel';
import { recoverTvSeries } from './tv-progress';
import { withDefaultDependencies } from './dependencies';

interface BotOptions extends Omit<HandlerDependencies, 'api' | 'store'> {
  token: string;
  botInfo?: UserFromGetMe;
  store?: RequestStore;
  recoveryAdapters?: RecoveryAdapters;
}

/** Costruisce il bot e collega gli adapter esterni ai due handler applicativi. */
export type PlexBot = Bot & {
  recoverLogs(): Promise<void>;
  fastRecovery(event: FastRecoveryTick): Promise<void>;
};

export const createPlexBot = ({
  token,
  botInfo,
  store,
  recoveryAdapters,
  ...options
}: BotOptions): PlexBot => {
  const bot = new Bot(token, { botInfo });
  // Lo store può essere sostituito dai test senza inizializzare Google Sheets.
  const dependencies: HandlerDependencies = {
    ...options,
    api: bot.api,
    store: store ?? new SheetRequestStore(),
  };
  const write = <Value>(work: () => Promise<Value>) =>
    serializeBotUpdate(() => withStoreReads(dependencies.store, work));
  const recover = () => recoverRequestLogs(dependencies);
  if (recoveryAdapters) {
    if (recoveryAdapters.panelStore) {
      dependencies.recoveryPanel = new RecoveryPanel(
        bot.api,
        recoveryAdapters.panelStore,
        dependencies.logChannel,
        async () => (await recoveryAdapters.store.read()).mode
      );
    }
    dependencies.recovery = new RecoveryControl(
      {
        ...recoveryAdapters,
        updatePanel: async (mode) => {
          await dependencies.recoveryPanel?.sync(mode);
        },
      },
      recover,
      undefined,
      async () => dependencies.store.hasPendingRecovery?.() ?? true
    );
  }

  const handleMessage = createMessageHandler(dependencies);
  const handleCallbackQuery = createCallbackQueryHandler(dependencies);
  bot.catch((error) => console.error(error));
  bot.use((_context, next) => write(next));
  bot.on('message', async (context) => handleMessage(context.message));
  bot.on('channel_post', async (context) => {
    if (!(await handleRecoveryCommand(context.channelPost, dependencies))) {
      await handleResendCommand(context.channelPost, dependencies);
    }
  });
  bot.on('callback_query', async (context) => handleCallbackQuery(context.callbackQuery));
  return Object.assign(bot, {
    recoverLogs: () =>
      write(async () => {
        const deadline = Date.now() + 45_000;
        if (dependencies.recovery) {
          await dependencies.recovery.normalTick();
        } else {
          await recover();
        }
        await recoverTvSeries(withDefaultDependencies(dependencies), deadline);
      }),
    fastRecovery: (event: FastRecoveryTick) =>
      serializeBotUpdate(async () => {
        await dependencies.recovery?.fastTick(event);
      }),
  });
};

/** Avvia la modalità locale long-polling dopo aver sincronizzato il menu. */
export const startPolling = async (bot: Bot, adminChat?: string): Promise<void> => {
  await registerTelegramCommands(bot);
  if (adminChat) {
    await registerAdminCommands(bot, adminChat);
  }
  await bot.start();
};
