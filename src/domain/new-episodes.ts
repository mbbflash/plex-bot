import { addDays } from './radar';
import { monthNames } from './rome-date';

/** Ciò che TMDB sa di una serie: basta a dire che cosa è uscito, senza conservarne la scheda. */
export interface SeriesProgress {
  /** Conclusa o cancellata. */
  ended: boolean;
  /** Il giorno dell'ultimo episodio uscito, nel paese d'origine. */
  last: string;
  seasons: {
    season: number;
    /** Episodi già usciti; 0 per una stagione soltanto annunciata. */
    released: number;
    /** Episodi previsti, usciti compresi. */
    planned: number;
    from?: string;
  }[];
}

/** Episodi su Plex per stagione, speciali esclusi. */
export type PlexSeasons = Record<number, number>;

export type NewsGroup = 'seasons' | 'episodes' | 'other' | 'unknown';
export interface SeriesFinding {
  group: NewsGroup;
  detail: string;
  last: string;
}

const RECENT_DAYS = 365;

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

const month = (date: string) => monthNames[Number(date.slice(5, 7)) - 1];

/** "il 22 dicembre", "l’8 marzo 2025"; l'anno c'è solo se non è quello in corso. */
const on = (date: string, today: string): string => {
  const day = Number(date.slice(8));
  const year = date.slice(0, 4);
  return `${[1, 8, 11].includes(day) ? 'l’' : 'il '}${day} ${month(date)}${year === today.slice(0, 4) ? '' : ` ${year}`}`;
};

const episodesText = (season: number, first: number, last: number) =>
  `stagione ${season}, ${first === last ? `episodio ${first}` : `episodi ${first}-${last}`}`;

const count = (episodes: number) => `${episodes} ${episodes === 1 ? 'episodio' : 'episodi'}`;

const seasonsText = (seasons: SeriesProgress['seasons'], last: string, today: string): string => {
  const [first] = seasons;
  const latest = seasons.at(-1)!;
  const { released, planned } = latest;
  const finished = released === planned;
  if (seasons.length > 1) {
    const since = first.from ?? last;
    const year = since.slice(0, 4) === today.slice(0, 4) ? '' : ` ${since.slice(0, 4)}`;
    const names = `${seasons.length === 2 ? `${first.season} e ` : `${first.season}-`}${latest.season}`;
    return `stagioni ${names}, ${count(total(seasons.map((item) => item.released)))} · uscite da ${month(since)}${year}`;
  }
  return finished
    ? `stagione ${first.season}, ${count(released)} · uscita ${on(first.from ?? last, today)}`
    : `stagione ${first.season}, ${released === 1 ? 'uscito' : 'usciti'} ${count(released)} · l’ultimo ${on(last, today)}`;
};

/**
 * Che cosa è uscito dopo l'ultimo episodio su Plex. `'read'` vuol dire che il conteggio non basta:
 * serve `latest`, il numero dell'ultimo episodio nella stagione più recente su Plex.
 */
export const findNews = (
  plex: PlexSeasons,
  { ended, last, seasons }: SeriesProgress,
  today: string,
  latest?: number
): SeriesFinding | 'read' | undefined => {
  if (ended && last < addDays(today, -RECENT_DAYS)) {
    return undefined;
  }
  const top = Math.max(0, ...Object.keys(plex).map(Number));
  const known = seasons.find(({ season }) => season === top);
  if (top && (!known || Math.max(plex[top], latest ?? 0) > known.planned)) {
    // Stagioni divise in un altro modo: solo il totale può dire che non manca niente.
    return total(Object.values(plex)) >= total(seasons.map(({ released }) => released))
      ? undefined
      : { group: 'other', detail: 'su Plex gli episodi sono numerati in un altro modo', last };
  }
  if (known && latest === undefined && plex[top] < known.released) {
    return 'read';
  }
  const fresh = seasons.filter(({ season, released }) => season > top && released > 0);
  // Senza rileggere, la stagione è completa.
  const first = (latest ?? known?.released ?? 0) + 1;
  const missing = known && first <= known.released && episodesText(top, first, known.released);
  if (fresh.length) {
    const text = seasonsText(fresh, last, today);
    return { group: 'seasons', detail: missing ? `${missing}, e ${text}` : text, last };
  }
  return missing
    ? {
        group: 'episodes',
        detail: `${missing} · ${first === known.released ? 'uscito' : 'l’ultimo'} ${on(last, today)}`,
        last,
      }
    : undefined;
};
