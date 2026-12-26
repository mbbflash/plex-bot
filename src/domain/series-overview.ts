import type { AvailabilityResult } from './plex-availability';
import { formatEpisodeNumber, formatSeason } from './episode-code';
import { formatElapsed, latestRegularSeason } from './plex-format';

/** Stato di una stagione ricavato da ciò che Plex contiene, unendo tutte le librerie. */
export type SeasonState =
  | { kind: 'present'; season: number; episodes: number[]; missing: number[]; latest: number }
  | { kind: 'unnumbered'; season: number }
  | { kind: 'absent'; season: number };

const MAX_GRID_SEASONS = 12;
const MAX_LISTED_EPISODES = 10;
export const NEUTRAL_GRID_SEASONS = 8;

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

/**
 * Stagioni della griglia di una serie presente: da S01 alla successiva all'ultima regolare,
 * limitate alle più recenti. Con soli speciali la griglia propone soltanto S01.
 */
export const seasonGrid = (result: AvailabilityResult): number[] => {
  const next = (latestRegularSeason(result) ?? 0) + 1;
  const first = Math.max(1, next - MAX_GRID_SEASONS + 1);
  return Array.from({ length: next - first + 1 }, (_, index) => first + index);
};

export const neutralSeasonGrid = (): number[] =>
  Array.from({ length: NEUTRAL_GRID_SEASONS }, (_, index) => index + 1);

/** Elenca gli episodi mancanti fino a un massimo leggibile. */
export const formatMissingEpisodes = (missing: number[]): string => {
  const listed = missing.slice(0, MAX_LISTED_EPISODES).map(formatEpisodeNumber).join(', ');
  const others = missing.length - MAX_LISTED_EPISODES;
  return others > 0 ? `${listed} e altri ${others}` : listed;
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

/** Ultimo episodio presente di una stagione, unendo le librerie, con la sua data di caricamento. */
export const seasonLatestUpload = (
  result: AvailabilityResult,
  season: number
): { episode: number; addedAt: Date } | undefined => {
  const state = seasonState(result, season);
  if (state.kind !== 'present' || result.status !== 'present') {
    return undefined;
  }
  const addedAt = earliest(
    result.entries.flatMap((entry) =>
      entry.details.kind === 'series'
        ? entry.details.seasonProgress
            .filter(
              (item) => item.season === season && item.latestEpisode?.episode === state.latest
            )
            .map((item) => item.latestEpisode?.addedAt)
        : []
    )
  );
  return addedAt ? { episode: state.latest, addedAt } : undefined;
};

/** Tipo della richiesta stagionale riportato all'admin, calcolato dal controllo finale. */
export const seasonRequestKind = (
  result: AvailabilityResult,
  season: number,
  now = new Date()
): string => {
  if (result.status === 'unknown') {
    return '❔ copertura non verificabile';
  }
  const state = seasonState(result, season);
  if (state.kind === 'absent') {
    return '🆕 stagione non presente';
  }
  if (state.kind === 'unnumbered') {
    return '❔ copertura non verificabile';
  }
  if (state.missing.length > 0) {
    return `⚠️ episodi mancanti: ${formatMissingEpisodes(state.missing)}`;
  }
  const upload = seasonLatestUpload(result, season);
  const age = upload ? ` (caricato ${formatElapsed(upload.addedAt, now)})` : '';
  return `🔄 nuovi episodi dopo ${formatEpisodeNumber(state.latest)}${age}`;
};

/** Riga di stato di una stagione nel testo della scheda di una serie presente. */
export const formatSeasonLine = (state: SeasonState): string => {
  const code = formatSeason(state.season);
  if (state.kind === 'absent') {
    return `${code} · non presente`;
  }
  if (state.kind === 'unnumbered') {
    return `${code} · presente`;
  }
  if (state.missing.length === 0) {
    return `${code} · E01–${formatEpisodeNumber(state.latest)}`;
  }
  const verb = state.missing.length === 1 ? 'manca' : 'mancano';
  return `${code} · fino a ${formatEpisodeNumber(state.latest)}, ${verb} ${formatMissingEpisodes(state.missing)}`;
};

/** Azione proposta sulla scheda di una serie presente; ogni azione inoltra una stagione. */
export type SeriesAction =
  | { kind: 'latest'; state: SeasonState }
  | { kind: 'missing'; season: number }
  | { kind: 'absent'; season: number }
  | { kind: 'next'; season: number };

/**
 * Azioni della scheda di una serie presente, nell'ordine mostrato: prima la scorciatoia
 * sull'ultima stagione, poi i buchi e le stagioni assenti, infine la stagione successiva.
 * Le stagioni senza buchi non generano azioni: il loro stato compare soltanto nel testo.
 */
export const seriesActions = (result: AvailabilityResult): SeriesAction[] => {
  const latest = latestRegularSeason(result);
  const states = seasonGrid(result)
    .filter((season) => latest !== undefined && season < latest)
    .map((season) => seasonState(result, season));
  const next = (latest ?? 0) + 1;
  return [
    ...(latest === undefined
      ? []
      : [{ kind: 'latest' as const, state: seasonState(result, latest) }]),
    ...states
      .filter((state) => state.kind === 'present' && state.missing.length > 0)
      .map((state) => ({ kind: 'missing' as const, season: state.season })),
    ...states
      .filter((state) => state.kind === 'absent')
      .map((state) => ({ kind: 'absent' as const, season: state.season })),
    { kind: 'next', season: next },
  ];
};
