import { setContacts } from './bot/contact';
import { setServerName } from './bot/server-name';
import { createPlexBot, type PlexBot } from './bot/create-bot';
import type { NewEpisodesOptions } from './bot/new-episodes';
import type { RadarOptions } from './bot/radar/radar';
import type { RecapOptions } from './bot/recap/recap';
import type { SagasOptions } from './bot/sagas';
import type { StatisticsOptions } from './bot/statistics/statistics';
import type { Environment, PlexEnvironment } from './config/environment';
import type { RecoveryScheduler } from './domain/recovery-control';
import type { BotDatabase } from './infrastructure/bot-database';
import { readUsage, usageConfig } from './infrastructure/cloudflare-usage';
import { CachedPlexAvailability } from './infrastructure/plex-availability';
import { PlexClient } from './infrastructure/plex-client';
import { readEpisodes, readShows } from './infrastructure/plex-shows';
import {
  inventorySource,
  loadInventory,
  type Inventory,
  type InventoryStorage,
} from './infrastructure/plex-inventory';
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
import { createTitleCatalog } from './infrastructure/titles';
import { TmdbRadar } from './infrastructure/tmdb-radar';
import { wantedSeries } from './infrastructure/wanted-series';
import { WikidataPeople } from './infrastructure/wikidata-people';
import { WikidataSagas } from './infrastructure/wikidata-sagas';

/** Disponibilità e stato del server condividono lo stesso client Plex. */
const plexServices = (
  config?: PlexEnvironment,
  storage?: InventoryStorage,
  addressStorage?: InventoryStorage
) => {
  if (!config) {
    return {};
  }
  const client = new PlexClient(config, undefined, { addressStorage });
  return {
    client,
    plex: new CachedPlexAvailability(config, client, { storage }),
    plexStatus: new LivePlexServerStatus(client),
  };
};

// TMDB richiede di mostrare il proprio logo: senza logo la chiave resta inutilizzata.
const tmdbToken = () =>
  process.env.TMDB_ATTRIBUTION_LOGO_URL ? process.env.TMDB_READ_ACCESS_TOKEN : undefined;

/** IMDb con TMDB di riserva, se è configurato e gli amministratori non l'hanno spento. */
const titleCatalog = (database: BotDatabase) =>
  createTitleCatalog(tmdbToken(), new SqlTmdbSwitch(database));

interface CloudflareParts {
  inventory?: InventoryStorage;
  /** L'ultimo indirizzo del server, per quando plex.tv non risponde. */
  plexAddress?: InventoryStorage;
  /** Il recap ha bisogno di un orologio, quindi esiste solo su Cloudflare. */
  recap?: Pick<RecapOptions, 'store' | 'schedule'>;
  /** Come il recap, si preparano da sole di notte. */
  statistics?: Pick<StatisticsOptions, 'store' | 'schedule'>;
  radar?: Pick<RadarOptions, 'store' | 'schedule'>;
  newEpisodes?: Pick<NewEpisodesOptions, 'store' | 'schedule'>;
  sagas?: Pick<SagasOptions, 'store' | 'schedule'>;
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
    library: () =>
      readLibraryTitles(client, plex, AbortSignal.timeout(RECAP_READ_MS), recap.animeLibraries),
  };

const sagasOptions = (
  parts: Pick<SagasOptions, 'store' | 'schedule'>,
  library: () => Inventory | undefined
): SagasOptions => ({
  ...parts,
  source: new WikidataSagas(),
  library: () => {
    const saved = library();
    return saved && new Set([...saved.movie.keys(), ...saved.series.keys()]);
  },
});

/** Il bot completo, uguale in locale e su Cloudflare: cambiano solo database e orologio. */
export const configuredBot = (
  environment: Environment,
  database: BotDatabase,
  scheduler?: RecoveryScheduler,
  { inventory, plexAddress, recap, statistics, radar, newEpisodes, sagas }: CloudflareParts = {}
): PlexBot => {
  const token = tmdbToken();
  const { client, ...plex } = plexServices(environment.plex, inventory, plexAddress);
  const tmdb = token ? new SqlTmdbSwitch(database) : undefined;
  const usage = usageConfig(process.env);
  // La libreria che il bot rilegge ogni 30 minuti: nessuna chiamata in più a Plex.
  const library = () =>
    inventory &&
    environment.plex &&
    loadInventory(inventory, Date.now(), inventorySource(environment.plex))?.value;
  setContacts(environment.contacts);
  setServerName(environment.serverName);
  return createPlexBot({
    token: environment.token,
    botInfo: environment.botInfo,
    logChannel: environment.logChannel,
    donationUrl: environment.donationUrl,
    label: environment.label,
    titles: titleCatalog(database),
    openCards: database.openCards,
    arrivals: database.arrivals,
    films: inventory && environment.plex ? () => library()?.movie : undefined,
    presentNotices: database.presentNotices,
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
    radar:
      radar && inventory && client && token && tmdb
        ? {
            ...radar,
            tmdb,
            catalog: new TmdbRadar(token),
            library,
            wanted: () => wantedSeries(database),
          }
        : undefined,
    newEpisodes:
      newEpisodes && environment.plex && client && token && tmdb
        ? {
            ...newEpisodes,
            tmdb,
            catalog: new TmdbRadar(token),
            shows: () => readShows(client, environment.plex!),
            episodes: (keys) => readEpisodes(client, keys),
          }
        : undefined,
    sagas: sagas && inventory && client && sagasOptions(sagas, library),
    people: inventory && environment.plex ? new WikidataPeople() : undefined,
    tmdb,
    tvAttributionLogoUrl: token && process.env.TMDB_ATTRIBUTION_LOGO_URL,
    creditsImages: {
      plain: process.env.CREDITS_IMAGE_URL,
      withTmdb: process.env.CREDITS_IMAGE_TMDB_URL,
    },
    // Gli allarmi che fanno da orologio esistono solo su Cloudflare, mai in locale.
    onCloudflare: scheduler !== undefined,
    usage: usage && (() => readUsage(usage)),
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
