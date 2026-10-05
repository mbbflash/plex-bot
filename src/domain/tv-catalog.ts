import type { AvailabilityResult } from './plex-availability';
import { seasonState } from './series-overview';

export interface CatalogSeason {
  season: number;
  airDate?: string;
}
export interface CatalogSeries {
  imdbId: string;
  providerId: number;
  title: string;
  seasons: CatalogSeason[];
  observedAt: string;
}
export interface CatalogEpisode {
  episode: number;
  airDate?: string;
}
export interface EpisodeCatalog {
  imdbId: string;
  season: number;
  episodes: CatalogEpisode[];
  observedAt: string;
  concluded?: boolean;
}
export interface TvEpisodeCatalog {
  series(imdbId: string): Promise<CatalogSeries | undefined>;
  season(imdbId: string, season: number): Promise<EpisodeCatalog | undefined>;
  seasons?(imdbId: string, seasons: number[]): Promise<EpisodeCatalog[] | undefined>;
}
export const disabledTvCatalog: TvEpisodeCatalog = {
  series: async () => undefined,
  season: async () => undefined,
};

export const romeDay = (now = new Date()): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = (name: string) => parts.find((part) => part.type === name)!.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
};
export const validAirDate = (date: unknown): date is string =>
  typeof date === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().slice(0, 10) === date;

export const releasedEpisodes = (catalog: EpisodeCatalog, now = new Date()): number[] =>
  catalog.episodes
    .filter((item) => validAirDate(item.airDate) && item.airDate < romeDay(now))
    .map((item) => item.episode);

export const episodeCoverage = (
  availability: AvailabilityResult,
  season: number,
  catalog?: EpisodeCatalog,
  now = new Date()
): {
  present: number[];
  missing?: number[];
  status: 'unknown' | 'missing' | 'current' | 'complete';
} => {
  const state = seasonState(availability, season);
  const present = state.kind === 'present' ? state.episodes : [];
  if (
    availability.status === 'unknown' ||
    state.kind === 'unnumbered' ||
    !catalog ||
    catalog.season !== season ||
    !Number.isFinite(Date.parse(catalog.observedAt)) ||
    Date.parse(catalog.observedAt) > now.valueOf() ||
    now.valueOf() - Date.parse(catalog.observedAt) > 15 * 60_000 ||
    present.some((episode) => !catalog.episodes.some((item) => item.episode === episode))
  ) {
    return { present, status: 'unknown' };
  }
  const released = releasedEpisodes(catalog, now);
  if (!released.length) {
    return { present, status: 'unknown' };
  }
  const missing = released.filter((episode) => !present.includes(episode));
  return {
    present,
    missing,
    status: missing.length
      ? 'missing'
      : catalog.concluded && released.length === catalog.episodes.length
        ? 'complete'
        : 'current',
  };
};
