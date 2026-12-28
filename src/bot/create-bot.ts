import { Bot, type Context, type NextFunction } from 'grammy';
import { RateLimit } from '../domain/rate-limit';
import { isPermanentTelegramFailure, safeError } from '../domain/safe-error';
import { serializeBotUpdate } from '../domain/serial-queue';
import { recoverRequestLogs } from './request-log-delivery';
import type { BotFullInfo } from 'grammy/types';
import { registerAdminCommands, registerTelegramCommands } from './commands';
import { createCallbackQueryHandler } from './handlers/callback-query-handler';
import { createMessageHandler } from './handlers/message-handler';
import type { HandlerDependencies } from './types';
import { isAddressedTo, labelChannelMessages } from './channel-label';
import type { UserAccessStore } from '../domain/user-access';
import { createAccessGate } from './access-gate';
import { recoverAccessCards, type AccessDependencies } from './access-decisions';
import { logCallbackFailure, withCallbackFeedback } from './callback-feedback';
import { handleAccessCallback, handleAccessMessage } from './handlers/access-panel-handler';
import { RecoveryControl, type RecoveryAdapters } from './recovery-control';
import type { FastRecoveryTick } from '../domain/recovery-control';
import { handleRecoveryCommand } from './handlers/recovery-command-handler';
import { handleLimitsCommand } from './handlers/limits-command-handler';
import { handleResendCommand } from './handlers/resend-command-handler';
import { handleCreditsCallback } from './handlers/credits-handler';
import { announceArrivals } from './arrivals';
import { handleArrivalsCallback } from './handlers/arrivals-handler';
import { handleOpenListCallback, handleOpenListCommand } from './handlers/open-list-handler';
import { handleNewEpisodesCallback } from './handlers/new-episodes-handler';
import { handleSagasCallback } from './handlers/sagas-handler';
import { handlePeopleCallback, handlePeopleCommand } from './handlers/people-handler';
import { handleRadarCallback, handleRadarCommand } from './handlers/radar-handler';
import { handleRecapCallback, handleRecapCommand } from './handlers/recap-handler';
import { NewEpisodes, type NewEpisodesOptions } from './new-episodes';
import { Radar, type RadarOptions } from './radar/radar';
import { Recap, type RecapOptions } from './recap/recap';
import { Sagas, type SagasOptions } from './sagas';
import { handleStatisticsCallback, handleStatisticsCommand } from './handlers/statistics-handler';
import { Statistics, type StatisticsOptions } from './statistics/statistics';
import { RecoveryPanel } from './recovery-panel';
import { newSeriesRound, recoverSeriesPass, type SeriesRound } from './tv-recovery';
import { deliverPendingNotices, nextNotice } from './pending-notices';
import { recoverOneIssue } from './tv-issue-recovery';
import { withDefaultDependencies } from './dependencies';

interface BotOptions extends Omit<
  HandlerDependencies,
  'api' | 'recap' | 'statistics' | 'radar' | 'newEpisodes' | 'sagas'
> {
  token: string;
  botInfo?: BotFullInfo;
  access: UserAccessStore;
  recoveryAdapters?: RecoveryAdapters;
  recap?: RecapOptions;
  statistics?: StatisticsOptions;
  radar?: RadarOptions;
  newEpisodes?: NewEpisodesOptions;
  sagas?: SagasOptions;
  label?: string;
}

/** Nessuno arriva a tanto con le dita; oltre, gli update si scartano prima di toccare i dati. */
const UPDATES_PER_MINUTE = 40;
const UPDATES_PER_DAY = 2_000;
const RECOVERY_BUDGET_MS = 45_000;

/** Costruisce il bot e collega gli adapter esterni ai due handler applicativi. */
export type PlexBot = Bot & {
  /** Il giro dei 30 minuti; `series: false` quando le serie hanno un'esecuzione tutta loro. */
  recoverLogs(options?: { series?: boolean }): Promise<void>;
  /** Controlla qualche serie seguita o richiesta; `true` se conviene richiamarlo subito. */
  recoverSeries(round: SeriesRound): Promise<boolean>;
  fastRecovery(event: FastRecoveryTick): Promise<void>;
  /** Assente quando Plex non è configurato. */
  plexReachable?: () => Promise<boolean>;
  /** Rilegge la libreria di Plex prima che qualcuno la cerchi. */
  refreshPlex(): Promise<void>;
  /** Manda gli avvisi rimasti fuori dai primi cinque. */
  deliverNotices(): Promise<void>;
  /** Quando richiamarlo; `undefined` se tutti sono stati avvisati. */
  nextNotice(): Promise<number | undefined>;
  /** Dice a chi gestisce il bot quali film chiesti sono arrivati su Plex. */
  announceArrivals(): Promise<void>;
  /** Assente quando il canale del recap non è configurato. */
  recap?: Recap;
  /** Assenti quando Plex non è configurato o manca un orologio. */
  statistics?: Statistics;
  /** Assente senza TMDB o senza Plex. */
  radar?: Radar;
  newEpisodes?: NewEpisodes;
  /** Assente senza Plex. */
  sagas?: Sagas;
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
      !(await handleRecapCommand(channelPost, dependencies)) &&
      !(await handleStatisticsCommand(channelPost, dependencies)) &&
      !(await handleRadarCommand(channelPost, dependencies)) &&
      !(await handleOpenListCommand(channelPost, dependencies)) &&
      !(await handlePeopleCommand(channelPost, dependencies)) &&
      !(await handleRecoveryCommand(channelPost, dependencies)) &&
      !(await handleLimitsCommand(channelPost, dependencies))
    ) {
      await handleResendCommand(channelPost, dependencies);
    }
  });
  bot.on('callback_query', async ({ callbackQuery }) => {
    let admitted = false;
    await withCallbackFeedback(bot.api, async (query) => {
      admitted =
        !(await handleAccessCallback(query, access)) &&
        !(await handleCreditsCallback(query, dependencies)) &&
        !(await handleRecapCallback(query, dependencies)) &&
        !(await handleStatisticsCallback(query, dependencies)) &&
        !(await handleRadarCallback(query, dependencies)) &&
        !(await handleOpenListCallback(query, dependencies)) &&
        !(await handleNewEpisodesCallback(query, dependencies)) &&
        !(await handleSagasCallback(query, dependencies)) &&
        !(await handlePeopleCallback(query, dependencies)) &&
        !(await handleArrivalsCallback(query, dependencies)) &&
        (await gate.callback(query));
    })(callbackQuery);
    if (admitted) {
      await handleCallbackQuery(callbackQuery);
    }
  });
};

/** Primo passaggio di ogni update, prima della coda e di qualsiasi scrittura. */
const updateBoundary = (
  write: (work: () => Promise<void>) => Promise<void>,
  logChannel: string
) => {
  const minute = new RateLimit(UPDATES_PER_MINUTE, 60_000);
  const day = new RateLimit(UPDATES_PER_DAY, 24 * 60 * 60_000);
  return async ({ from, senderChat, channelPost }: Context, next: NextFunction): Promise<void> => {
    if (channelPost && String(channelPost.chat.id) !== logChannel) {
      // Chiunque può aggiungere il bot a un proprio canale: lì non risponde.
      return;
    }
    // Gli amministratori anonimi di tutti i gruppi hanno lo stesso mittente; la chat li distingue.
    const sender = senderChat?.id ?? from?.id;
    if (sender !== undefined && !(minute.allows(String(sender)) && day.allows(String(sender)))) {
      return;
    }
    try {
      await write(next);
    } catch (error) {
      // Rispondere con un errore farebbe solo ripetere a Telegram un update che fallirà ancora.
      if (!isPermanentTelegramFailure(error)) {
        throw error;
      }
      logCallbackFailure('refused', error);
    }
  };
};

/** Pulizia non urgente: se non riesce, riprova al giro successivo. */
const tidyContexts = async ({ store }: HandlerDependencies): Promise<void> => {
  try {
    await store.removeExpiredContexts?.(Date.now());
  } catch (error) {
    logCallbackFailure('context-retention', error);
  }
};

const recoverIssues = async (
  dependencies: HandlerDependencies,
  deadline: number
): Promise<void> => {
  try {
    await recoverOneIssue(withDefaultDependencies(dependencies), deadline);
  } catch (error) {
    logCallbackFailure('issue-recovery', error);
  }
};

const noticeJobs = (dependencies: HandlerDependencies) => ({
  deliverNotices: () => serializeBotUpdate(() => deliverPendingNotices(dependencies)),
  nextNotice: () => nextNotice(dependencies),
});

const plexCheck = ({ plexStatus }: Pick<BotOptions, 'plexStatus'>) =>
  plexStatus && (async () => (await plexStatus.check()) === 'up');

const adminReports = (
  {
    recap,
    statistics,
    radar,
    newEpisodes,
    sagas,
    logChannel,
  }: Pick<BotOptions, 'recap' | 'statistics' | 'radar' | 'newEpisodes' | 'sagas' | 'logChannel'>,
  api: HandlerDependencies['api']
) => ({
  recap: recap && new Recap(recap, api, logChannel),
  statistics: statistics && new Statistics(statistics, api, logChannel),
  radar: radar && new Radar(radar, api, logChannel),
  newEpisodes: newEpisodes && new NewEpisodes(newEpisodes, api, logChannel),
  sagas: sagas && new Sagas(sagas, api, logChannel),
});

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
  const reports = adminReports(options, bot.api);
  const dependencies: HandlerDependencies = {
    ...options,
    api: bot.api,
    ...reports,
    store,
    // Vale anche per chi amministrava il canale ed è tornato in attesa.
    excluded: async (user) => ((await access.get(user))?.status ?? 'approved') !== 'approved',
  };
  const { logChannel, openCards } = options;
  const accessDependencies = { api: bot.api, logChannel, openCards, access };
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

  const turn = serializeBotUpdate;
  const recoverSeries = (round: SeriesRound, deadline = Date.now() + RECOVERY_BUDGET_MS) =>
    recoverSeriesPass(withDefaultDependencies(dependencies), { round, deadline, turn });

  bot.catch((error) => console.error(safeError(error)));
  bot.use(updateBoundary(serializeBotUpdate, logChannel));
  registerUpdates(bot, dependencies, accessDependencies, label);
  return Object.assign(bot, {
    recoverLogs: async ({ series = true } = {}) => {
      const deadline = Date.now() + RECOVERY_BUDGET_MS;
      await serializeBotUpdate(async () => {
        if (dependencies.recovery) {
          await dependencies.recovery.normalTick();
        } else {
          await recover();
        }
        await recoverAccessCards(accessDependencies);
        await recoverIssues(dependencies, deadline);
        await tidyContexts(dependencies);
      });
      if (series) {
        await recoverSeries(newSeriesRound(), deadline);
      }
    },
    recoverSeries: (round: SeriesRound) => recoverSeries(round),
    plexReachable: plexCheck(options),
    ...reports,
    refreshPlex: async () => options.plex?.refresh?.(),
    ...noticeJobs(dependencies),
    announceArrivals: () => serializeBotUpdate(() => announceArrivals(dependencies)),
    fastRecovery: (event: FastRecoveryTick) =>
      turn(async () => void (await dependencies.recovery?.fastTick(event))),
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
