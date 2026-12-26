import { setContacts } from './bot/contact';
import { createPlexBot, type PlexBot } from './bot/create-bot';
import type { RecapOptions } from './bot/recap/recap';
import type { StatisticsOptions } from './bot/statistics/statistics';
import type { Environment, PlexEnvironment } from './config/environment';
import type { RecoveryScheduler } from './domain/recovery-control';
import type { BotDatabase } from './infrastructure/bot-database';
import { readUsage, usageConfig } from './infrastructure/cloudflare-usage';
import { imdbMetadataProvider } from './infrastructure/imdb';
import { CachedPlexAvailability } from './infrastructure/plex-availability';
import { PlexClient } from './infrastructure/plex-client';
import type { InventoryStorage } from './infrastructure/plex-inventory';
import { PlexViewing } from './infrastructure/plex-viewing';
import { requestedTitles } from './infrastructure/requested-titles';
import { readLibraryTitles } from './infrastructure/plex-titles';
import { LivePlexServerStatus } from './infrastructure/plex-server-status';
import {
  prepareRecoveryControl,
  SqlRecoveryStateStore,
} from './infrastructure/sql-recovery-control';
import { prepareRecoveryPanel, SqlRecoveryPanelStore } from './infrastructure/sql-recovery-panel';
import { SqlRequestStore } from './infrastructure/sql-request-store';
import { prepareUserAccess, SqlUserAccessStore } from './infrastructure/sql-user-access';
import { SqlTmdbSwitch } from './infrastructure/sql-tmdb-switch';
import { createTitleCatalog, switchedTvCatalog } from './infrastructure/titles';
import { TmdbCatalog } from './infrastructure/tmdb-catalog';

/** Disponibilità e stato del server condividono lo stesso client Plex. */
const plexServices = (config?: PlexEnvironment, storage?: InventoryStorage) => {
  if (!config) {
    return {};
  }
  const client = new PlexClient(config);
  return {
    client,
    plex: new CachedPlexAvailability(config, client, { storage }),
    plexStatus: new LivePlexServerStatus(client),
  };
};

// TMDB richiede di mostrare il proprio logo: senza logo la chiave resta inutilizzata.
const tmdbToken = () =>
  process.env.TMDB_ATTRIBUTION_LOGO_URL ? process.env.TMDB_READ_ACCESS_TOKEN : undefined;

interface CloudflareParts {
  inventory?: InventoryStorage;
  /** Il recap ha bisogno di un orologio, quindi esiste solo su Cloudflare. */
  recap?: Pick<RecapOptions, 'store' | 'schedule'>;
  /** Come il recap, si preparano da sole di notte. */
  statistics?: Pick<StatisticsOptions, 'store' | 'schedule'>;
}

/** Una lettura lenta non fa aspettare nessuno, ma deve finire. */
const RECAP_READ_MS = 120_000;

const recapOptions = (
  { recap, plex }: Environment,
  client: PlexClient,
  parts: Pick<RecapOptions, 'store' | 'schedule'>
): RecapOptions | undefined =>
  recap &&
  plex && {
    ...recap,
    ...parts,
    library: () => readLibraryTitles(client, plex, AbortSignal.timeout(RECAP_READ_MS)),
  };

/** Il bot completo, uguale in locale e su Cloudflare: cambiano solo database e orologio. */
export const configuredBot = (
  environment: Environment,
  database: BotDatabase,
  scheduler?: RecoveryScheduler,
  { inventory, recap, statistics }: CloudflareParts = {}
): PlexBot => {
  const token = tmdbToken();
  const { client, ...plex } = plexServices(environment.plex, inventory);
  const tmdb = token ? new SqlTmdbSwitch(database) : undefined;
  const usage = usageConfig(process.env);
  setContacts(environment.contacts);
  return createPlexBot({
    token: environment.token,
    botInfo: environment.botInfo,
    logChannel: environment.logChannel,
    donationUrl: environment.donationUrl,
    simpleFlow: environment.simpleFlow,
    label: environment.label,
    titles: createTitleCatalog(token, tmdb),
    openCards: database.openCards,
    store: new SqlRequestStore(database),
    access: new SqlUserAccessStore(database),
    ...plex,
    recap: client && recap && recapOptions(environment, client, recap),
    statistics: client &&
      environment.plex &&
      statistics && {
        ...statistics,
        source: new PlexViewing(client, environment.plex),
        requested: () => requestedTitles(database),
      },
    metadata: imdbMetadataProvider,
    tvCatalog: tmdb && switchedTvCatalog(new TmdbCatalog(token), tmdb),
    tmdb,
    tvAttributionLogoUrl: token && process.env.TMDB_ATTRIBUTION_LOGO_URL,
    creditsImages: {
      plain: process.env.CREDITS_IMAGE_URL,
      withTmdb: process.env.CREDITS_IMAGE_TMDB_URL,
    },
    // Gli allarmi che fanno da orologio esistono solo su Cloudflare, mai in locale.
    onCloudflare: scheduler !== undefined,
    usage: usage && (() => readUsage(usage)),
    tvFlowEnabled: process.env.TV_FLOW_ENABLED !== 'false',
    recoveryAdapters: scheduler && {
      store: new SqlRecoveryStateStore(database),
      panelStore: new SqlRecoveryPanelStore(database),
      scheduler,
    },
  });
};

/** Stati iniziali di un database vuoto; ripeterla non cambia ciò che esiste già. */
export const prepareTables = async (database: BotDatabase): Promise<void> => {
  await prepareUserAccess(database);
  await prepareRecoveryControl(database);
  await prepareRecoveryPanel(database);
};
