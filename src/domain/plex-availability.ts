export type PlexContentType = 'movie' | 'series';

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

export interface PlexAvailability {
  find(
    imdbId: string,
    type: PlexContentType,
    options?: { forceRefresh?: boolean; skipRecent?: boolean; title?: string }
  ): Promise<AvailabilityResult>;
}

export const disabledPlexAvailability: PlexAvailability = {
  find: async () => ({ status: 'unknown', reason: 'disabled' }),
};
