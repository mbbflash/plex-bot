import type { Bot } from 'grammy';
import type { RequestStore } from '../infrastructure/request-store';
import type { SqlArrivals } from '../infrastructure/sql-arrivals';
import type { WikidataPeople } from '../infrastructure/wikidata-people';
import type { SqlPresentNotices } from '../infrastructure/sql-present-notices';
import type { PlexAvailability } from '../domain/plex-availability';
import type { PlexServerStatus } from '../domain/plex-server-status';
import type { RecoveryControl } from './recovery-control';
import type { RecoveryPanel } from './recovery-panel';
import type { TitleCatalog } from '../domain/title-catalog';
import type { OpenCards } from '../domain/open-card';
import type { Usage } from '../domain/free-limits';
import type { TmdbSwitch } from '../domain/tmdb-switch';
import type { NewEpisodes } from './new-episodes';
import type { Radar } from './radar/radar';
import type { Recap } from './recap/recap';
import type { Sagas } from './sagas';
import type { Statistics } from './statistics/statistics';

/** Porzione delle API grammY consumata dagli handler. */
export type TelegramApi = Bot['api'];

/** Dipendenze condivise, esplicite e sostituibili dei flussi Telegram. */
export interface HandlerDependencies {
  api: TelegramApi;
  store: RequestStore;
  logChannel: string;
  plex?: PlexAvailability;
  plexStatus?: PlexServerStatus;
  recovery?: RecoveryControl;
  recoveryPanel?: RecoveryPanel;
  /** Presente solo quando TMDB è configurato: il logo è la condizione per usarlo. */
  tvAttributionLogoUrl?: string;
  /** Le immagini di `/credits`, con e senza il logo di TMDB; senza, i crediti sono un testo. */
  creditsImages?: { plain?: string; withTmdb?: string };
  /** Assente quando TMDB non è configurato: non c'è nulla da accendere. */
  tmdb?: TmdbSwitch;
  /** Vero quando il bot gira su Cloudflare e non sul computer di chi sviluppa. */
  onCloudflare?: boolean;
  /** Il consumo del piano gratuito; assente senza il token per leggerlo. */
  usage?: () => Promise<Usage>;
  /** Se manca, `/dona` non esiste e le notifiche non la citano. */
  donationUrl?: string;
  /** Recap delle novità; assente finché non è configurato il suo canale. */
  recap?: Recap;
  /** Statistiche di visione; assenti quando Plex non è configurato. */
  statistics?: Statistics;
  /** Uscite e titoli che mancano, per chi gestisce il bot; assente senza TMDB o senza Plex. */
  radar?: Radar;
  /** Controllo degli episodi nuovi; assente senza TMDB o senza Plex. */
  newEpisodes?: NewEpisodes;
  /** Seguiti e spin-off mancanti; assente senza Plex. */
  sagas?: Sagas;
  /** I film di attori e registi; assente senza Plex. */
  people?: Pick<WikidataPeople, 'search' | 'films'>;
  titles?: TitleCatalog;
  /** L'ultima schermata di ogni chat; senza, i pulsanti superati restano visibili. */
  openCards?: OpenCards;
  /** I film chiesti e arrivati su Plex; `films` non dà nulla finché non c'è una lettura recente. */
  arrivals?: SqlArrivals;
  films?: () => ReadonlyMap<string, unknown> | undefined;
  /** Senza, chi gestisce il bot non sa chi cercava un titolo già su Plex. */
  presentNotices?: SqlPresentNotices;
  /** Vero per chi è stato escluso o rifiutato: non deve ricevere più nessun avviso. */
  excluded?: (user: string) => Promise<boolean>;
}

/** Dipendenze con i default già applicati, consumate dai flussi interni. */
export type ResolvedDependencies = HandlerDependencies &
  Required<Pick<HandlerDependencies, 'plex' | 'plexStatus' | 'titles'>>;
