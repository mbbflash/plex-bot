import { Bot } from 'grammy';
import { serializeBotUpdate } from '../domain/serial-queue';
import { recoverRequestLogs } from './request-log-delivery';
import type { UserFromGetMe } from 'grammy/types';
import { withStoreReads } from '../infrastructure/request-store';
import { registerAdminCommands, registerTelegramCommands } from './commands';
import { createCallbackQueryHandler } from './handlers/callback-query-handler';
import { createMessageHandler } from './handlers/message-handler';
import type { HandlerDependencies } from './types';
import { isAddressedTo, labelChannelMessages } from './channel-label';
import type { UserAccessStore } from '../domain/user-access';
import { createAccessGate } from './access-gate';
import { recoverAccessCards, type AccessDependencies } from './access-decisions';
import { withCallbackFeedback } from './callback-feedback';
import { handleAccessCallback, handleAccessMessage } from './handlers/access-panel-handler';
import { RecoveryControl, type RecoveryAdapters } from './recovery-control';
import type { FastRecoveryTick } from '../domain/recovery-control';
import { handleRecoveryCommand } from './handlers/recovery-command-handler';
import { handleResendCommand } from './handlers/resend-command-handler';
import { RecoveryPanel } from './recovery-panel';
import { recoverTvSeries } from './tv-progress';
import { withDefaultDependencies } from './dependencies';

interface BotOptions extends Omit<HandlerDependencies, 'api'> {
  token: string;
  botInfo?: UserFromGetMe;
  access: UserAccessStore;
  recoveryAdapters?: RecoveryAdapters;
  label?: string;
}

/** Costruisce il bot e collega gli adapter esterni ai due handler applicativi. */
export type PlexBot = Bot & {
  recoverLogs(): Promise<void>;
  fastRecovery(event: FastRecoveryTick): Promise<void>;
};

/** Le azioni admin verificano da sé i permessi; tutto il resto passa dal controllo accessi. */
const registerUpdates = (
  bot: Bot,
  dependencies: HandlerDependencies,
  access: AccessDependencies,
  label?: string
): void => {
  const gate = createAccessGate(access);
  const handleMessage = createMessageHandler(dependencies);
  const handleCallbackQuery = createCallbackQueryHandler(dependencies);
  bot.on('message', async ({ message }) => {
    if (!(await handleAccessMessage(message, access)) && (await gate.message(message))) {
      await handleMessage(message);
    }
  });
  bot.on('channel_post', async ({ channelPost, me }) => {
    if (label && !isAddressedTo(channelPost, me.username)) {
      return;
    }
    if (
      !(await handleAccessMessage(channelPost, access)) &&
      !(await handleRecoveryCommand(channelPost, dependencies))
    ) {
      await handleResendCommand(channelPost, dependencies);
    }
  });
  bot.on('callback_query', async ({ callbackQuery }) => {
    let admitted = false;
    await withCallbackFeedback(bot.api, async (query) => {
      admitted = !(await handleAccessCallback(query, access)) && (await gate.callback(query));
    })(callbackQuery);
    if (admitted) {
      await handleCallbackQuery(callbackQuery);
    }
  });
};

export const createPlexBot = ({
  token,
  botInfo,
  store,
  access,
  recoveryAdapters,
  label,
  ...options
}: BotOptions): PlexBot => {
  const bot = new Bot(token, { botInfo });
  if (label) {
    bot.api.config.use(labelChannelMessages(options.logChannel, label));
  }
  const dependencies: HandlerDependencies = {
    ...options,
    api: bot.api,
    store,
  };
  const accessDependencies = {
    api: bot.api,
    logChannel: options.logChannel,
    simpleFlow: options.simpleFlow,
    access,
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

  bot.catch((error) => console.error(error));
  bot.use((_context, next) => write(next));
  registerUpdates(bot, dependencies, accessDependencies, label);
  return Object.assign(bot, {
    recoverLogs: () =>
      write(async () => {
        const deadline = Date.now() + 45_000;
        if (dependencies.recovery) {
          await dependencies.recovery.normalTick();
        } else {
          await recover();
        }
        await recoverAccessCards(accessDependencies);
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
