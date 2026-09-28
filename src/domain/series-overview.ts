import type { AvailabilityResult } from './plex-availability';
import { latestRegularSeason } from './plex-format';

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
  const episodes = [...new Set(progress.flatMap((item) => item.episodes))].toSorted(
    (a, b) => a - b
  );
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

export const formatEpisodeNumber = (episode: number): string =>
  `E${String(episode).padStart(2, '0')}`;

/** Elenca gli episodi mancanti fino a un massimo leggibile. */
export const formatMissingEpisodes = (missing: number[]): string => {
  const listed = missing.slice(0, MAX_LISTED_EPISODES).map(formatEpisodeNumber).join(', ');
  const others = missing.length - MAX_LISTED_EPISODES;
  return others > 0 ? `${listed} e altri ${others}` : listed;
};

/** Tipo della richiesta stagionale riportato all'admin, calcolato dal controllo finale. */
export const seasonRequestKind = (result: AvailabilityResult, season: number): string => {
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
  return state.missing.length > 0
    ? `⚠️ episodi mancanti: ${formatMissingEpisodes(state.missing)}`
    : `🔄 nuovi episodi dopo ${formatEpisodeNumber(state.latest)}`;
};

/** Riga di stato di una stagione nel testo della scheda di una serie presente. */
export const formatSeasonLine = (state: SeasonState): string => {
  const code = `S${String(state.season).padStart(2, '0')}`;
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
