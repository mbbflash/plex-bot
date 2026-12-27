import type { AvailabilityResult } from './plex-availability';
import { seasonState } from './series-overview';
import type { ReleasedSeason } from './title-catalog';

export type SeasonNeed =
  | { kind: 'absent'; season: number; episodes: number[] }
  | { kind: 'missing'; season: number; episodes: number[] }
  | { kind: 'present'; season: number };

export interface SeriesPlan {
  status: 'unknown' | 'absent' | 'present';
  /** Stagioni regolari con almeno un episodio su Plex. */
  present: number[];
  /** Stagioni del tutto assenti da Plex: quelle uscite o, senza catalogo, i salti tra le presenti. */
  absent: number[];
  /** Ultima stagione con episodi mancanti, se non manca una stagione intera. */
  gap?: { season: number; episodes: number[] };
  /** Falso quando il catalogo non dice che cosa è uscito. */
  verified: boolean;
}

const range = (length: number): number[] => Array.from({ length }, (_, index) => index + 1);

/** Alcuni programmi usano l'anno come numero di stagione: lì i salti non vogliono dire nulla. */
const MAX_NUMBERED = 100;
const skippable = (present: number[]): number[] => {
  const latest = present.at(-1) ?? 0;
  return latest > MAX_NUMBERED ? [] : range(latest);
};

export const plexSeasons = (availability: AvailabilityResult): number[] =>
  availability.status === 'present'
    ? [
        ...new Set(
          availability.entries.flatMap(({ details }) =>
            details.kind === 'series' ? details.seasons.filter((season) => season > 0) : []
          )
        ),
      ].toSorted((a, b) => a - b)
    : [];

/**
 * Che cosa manca di una stagione. Se la numerazione di Plex non torna con quella del catalogo
 * (succede con gli anime) il conteggio non è affidabile e restano solo i buchi visti su Plex.
 */
export const seasonNeed = (
  availability: AvailabilityResult,
  season: number,
  released?: ReleasedSeason[]
): SeasonNeed => {
  const state = seasonState(availability, season);
  const count = released?.find((item) => item.season === season)?.episodes ?? 0;
  if (state.kind === 'absent') {
    return { kind: 'absent', season, episodes: range(count) };
  }
  if (state.kind === 'unnumbered') {
    return { kind: 'present', season };
  }
  const missing =
    count >= state.latest
      ? range(count).filter((episode) => !state.episodes.includes(episode))
      : state.missing;
  return missing.length
    ? { kind: 'missing', season, episodes: missing }
    : { kind: 'present', season };
};

export const seriesPlan = (
  availability: AvailabilityResult,
  released?: ReleasedSeason[]
): SeriesPlan => {
  const present = plexSeasons(availability);
  const verified = !!released?.length;
  if (availability.status === 'unknown' || !present.length) {
    const status = availability.status === 'unknown' ? 'unknown' : 'absent';
    return { status, present, absent: released?.map((item) => item.season) ?? [], verified };
  }
  const gaps = present
    .map((season) => seasonNeed(availability, season, released))
    .filter((need) => need.kind === 'missing');
  return {
    status: 'present',
    present,
    absent: (released?.map((item) => item.season) ?? skippable(present)).filter(
      (season) => !present.includes(season)
    ),
    gap: gaps.at(-1),
    verified,
  };
};
