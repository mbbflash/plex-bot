import type { AvailabilityResult } from './plex-availability';

/** Stato di una stagione ricavato da ciò che Plex contiene, unendo tutte le librerie. */
export type SeasonState =
  | { kind: 'present'; season: number; episodes: number[]; missing: number[]; latest: number }
  | { kind: 'unnumbered'; season: number }
  | { kind: 'absent'; season: number };

/**
 * Unisce gli indici degli episodi della stagione presenti in qualsiasi libreria: all'utente
 * interessa sapere se un episodio c'è da qualche parte, non in quale libreria.
 */
export const seasonState = (result: AvailabilityResult, season: number): SeasonState => {
  if (result.status !== 'present') {
    return { kind: 'absent', season };
  }
  const progress = result.entries.flatMap((entry) =>
    entry.details.kind === 'series'
      ? entry.details.seasonProgress.filter((item) => item.season === season)
      : []
  );
  if (progress.length === 0) {
    return { kind: 'absent', season };
  }
  // Un episodio 0 è uno speciale: non si può chiedere né seguire.
  const episodes = [...new Set(progress.flatMap((item) => item.episodes))]
    .filter((episode) => episode > 0)
    .toSorted((a, b) => a - b);
  const latest = episodes.at(-1);
  if (latest === undefined) {
    return { kind: 'unnumbered', season };
  }
  const present = new Set(episodes);
  // Gli episodi oltre l'ultimo presente non sono mancanti: il bot non può sapere se esistono.
  const missing = Array.from({ length: latest }, (_, index) => index + 1).filter(
    (episode) => !present.has(episode)
  );
  return { kind: 'present', season, episodes, missing, latest };
};

/** Data valida più vecchia: indica quando un episodio è diventato disponibile la prima volta. */
const earliest = (dates: (Date | undefined)[]): Date | undefined =>
  dates
    .filter((date): date is Date => date !== undefined && !Number.isNaN(date.valueOf()))
    .toSorted((left, right) => left.valueOf() - right.valueOf())
    .at(0);

/**
 * Episodio regolare numericamente più avanzato tra tutte le librerie, con la sua data di
 * caricamento. Un episodio precedente aggiunto più di recente non lo sostituisce.
 */
export const latestUpload = (
  result: AvailabilityResult
): { season: number; episode: number; addedAt: Date } | undefined => {
  if (result.status !== 'present') {
    return undefined;
  }
  const candidates = result.entries.flatMap((entry) =>
    entry.details.kind === 'series' && entry.details.latestEpisode
      ? [entry.details.latestEpisode]
      : []
  );
  const frontier = candidates
    .toSorted((left, right) => left.season - right.season || left.episode - right.episode)
    .at(-1);
  if (!frontier) {
    return undefined;
  }
  const addedAt = earliest(
    candidates
      .filter(({ season, episode }) => season === frontier.season && episode === frontier.episode)
      .map((candidate) => candidate.addedAt)
  );
  return addedAt ? { season: frontier.season, episode: frontier.episode, addedAt } : undefined;
};
