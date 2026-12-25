import type { LocalizedMetadataProvider } from './content-metadata';
import type { ContentType } from './content-type';

export type PlexFailureReason =
  | 'disabled'
  | 'timeout'
  | 'network'
  | 'http'
  | 'invalid-response'
  | 'server-mismatch'
  | 'invalid-library';

export interface PlexMovieDetails {
  kind: 'movie';
  addedAt?: Date;
}

export interface PlexShowDetails {
  kind: 'series';
  seasons: number[];
  specials: number;
  seasonProgress: PlexSeasonProgress[];
  latestEpisode?: { season: number; episode: number; addedAt?: Date };
}

export interface PlexSeasonProgress {
  season: number;
  episodeCount: number;
  /** Indici degli episodi numerati, ordinati e senza duplicati. */
  episodes: number[];
  latestEpisode?: { episode: number; addedAt?: Date };
}

export interface PlexAvailabilityEntry {
  libraryId: string;
  libraryTitle: string;
  details: PlexMovieDetails | PlexShowDetails;
}

export type AvailabilityResult =
  | { status: 'present'; entries: PlexAvailabilityEntry[] }
  | { status: 'absent' }
  | { status: 'unknown'; reason: PlexFailureReason };

export interface PlexCheckOptions {
  forceRefresh?: boolean;
  skipRecent?: boolean;
  /** Titolo per la ricerca rapida; l'inventario resta il fallback autorevole. */
  title?: string;
}

export interface PlexAvailability {
  find(imdbId: string, type: ContentType, options?: PlexCheckOptions): Promise<AvailabilityResult>;
  /** Rilegge la libreria in anticipo, così chi cerca non la aspetta. Non lancia mai. */
  refresh?(): Promise<void>;
}

export const disabledPlexAvailability: PlexAvailability = {
  find: async () => ({ status: 'unknown', reason: 'disabled' }),
};

/**
 * Opzioni di un controllo interattivo: aggiunge il titolo IMDb solo se il processo lo conosce già,
 * senza mai interrogare IMDb sul percorso critico.
 */
export const plexCheckOptions = (
  metadata: LocalizedMetadataProvider | undefined,
  imdbId: string,
  type: ContentType,
  options: PlexCheckOptions = {}
): PlexCheckOptions | undefined => {
  const title = metadata?.cached?.(imdbId, type)?.title;
  const result = title ? { ...options, title } : options;
  return Object.keys(result).length > 0 ? result : undefined;
};
