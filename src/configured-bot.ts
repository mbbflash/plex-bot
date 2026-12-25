import { setContacts } from './bot/contact';
import { createPlexBot, type PlexBot } from './bot/create-bot';
import type { Environment, PlexEnvironment } from './config/environment';
import type { RecoveryScheduler } from './domain/recovery-control';
import { imdbMetadataProvider } from './infrastructure/imdb';
import { CachedPlexAvailability } from './infrastructure/plex-availability';
import { PlexClient } from './infrastructure/plex-client';
import type { InventoryStorage } from './infrastructure/plex-inventory';
import { LivePlexServerStatus } from './infrastructure/plex-server-status';
import {
  prepareRecoveryControl,
  SheetRecoveryStateStore,
} from './infrastructure/sheet-recovery-control';
import {
  prepareRecoveryPanel,
  SheetRecoveryPanelStore,
} from './infrastructure/sheet-recovery-panel';
import { SheetRequestStore } from './infrastructure/sheet-request-store';
import { prepareUserAccess, SheetUserAccessStore } from './infrastructure/sheet-user-access';
import type { TableDocument } from './infrastructure/table-document';
import { createTitleCatalog } from './infrastructure/titles';
import { TmdbCatalog } from './infrastructure/tmdb-catalog';

/** Disponibilità e stato del server condividono lo stesso client Plex. */
const plexServices = (config?: PlexEnvironment, storage?: InventoryStorage) => {
  if (!config) {
    return {};
  }
  const client = new PlexClient(config);
  return {
    plex: new CachedPlexAvailability(config, client, { storage }),
    plexStatus: new LivePlexServerStatus(client),
  };
};

// TMDB richiede di mostrare il proprio logo: senza logo la chiave resta inutilizzata.
const tmdbToken = () =>
  process.env.TMDB_ATTRIBUTION_LOGO_URL ? process.env.TMDB_READ_ACCESS_TOKEN : undefined;

/** Il bot completo, uguale su AWS e su Cloudflare: cambiano solo database e orologio. */
export const configuredBot = (
  environment: Environment,
  document: () => TableDocument,
  scheduler?: RecoveryScheduler,
  inventoryStorage?: InventoryStorage
): PlexBot => {
  setContacts(environment.contacts);
  return createPlexBot({
    token: environment.token,
    botInfo: environment.botInfo,
    logChannel: environment.logChannel,
    donationUrl: environment.donationUrl,
    simpleFlow: environment.simpleFlow,
    label: environment.label,
    titles: createTitleCatalog(tmdbToken()),
    store: new SheetRequestStore(document()),
    access: new SheetUserAccessStore(document()),
    ...plexServices(environment.plex, inventoryStorage),
    metadata: imdbMetadataProvider,
    tvCatalog: new TmdbCatalog(tmdbToken()),
    tvAttributionLogoUrl: process.env.TMDB_ATTRIBUTION_LOGO_URL,
    tvFlowEnabled: process.env.TV_FLOW_ENABLED !== 'false',
    recoveryAdapters: scheduler && {
      store: new SheetRecoveryStateStore(document()),
      panelStore: new SheetRecoveryPanelStore(document()),
      scheduler,
    },
  });
};

/** Stati iniziali di un database vuoto; ripeterla non cambia ciò che esiste già. */
export const prepareTables = async (database: TableDocument): Promise<void> => {
  await prepareUserAccess(database);
  await prepareRecoveryControl(database);
  await prepareRecoveryPanel(database);
};
