import { romeDate } from './rome-date';

/** Le uscite della settimana e i titoli di successo che su Plex non ci sono. */
export type RadarKind = 'week' | 'month';

export interface AiredEpisode {
  season: number;
  episode: number;
  date: string;
}

/** Ciò che serve di una serie, senza conservare il resto della scheda di TMDB. */
export interface RadarSeries {
  tmdb: number;
  imdb?: string;
  title: string;
  year?: number;
  vote: number;
  votes: number;
  popularity: number;
  /** Rete o piattaforma d'origine, con il nome che ha in Italia. */
  network?: string;
  /** Piattaforma italiana che ha la serie in catalogo; non promette la stagione nuova. */
  italian?: string;
  /** L'origine è una delle piattaforme principali. */
  major: boolean;
  /** Reality, talk, notiziari, soap, documentari e programmi per bambini. */
  minor: boolean;
  /** Puntate future note: la prima di ogni stagione e la prossima in arrivo. */
  episodes: AiredEpisode[];
}

export interface RadarFilm {
  tmdb: number;
  imdb?: string;
  title: string;
  year?: number;
  vote: number;
  /** Assente quando in Italia non è ancora uscito in digitale. */
  italian?: string;
  released?: string;
}

/** Una serie con la puntata per cui se ne parla. */
export interface SeriesNews {
  series: RadarSeries;
  episode: AiredEpisode;
  /** L'ha chiesta o la segue qualcuno, ma su Plex non c'è. */
  wanted?: boolean;
}

export interface WeekNews {
  from: string;
  to: string;
  mine: SeriesNews[];
  fresh: SeriesNews[];
  seasons: SeriesNews[];
  episodes: SeriesNews[];
  soon: SeriesNews[];
}

export interface MonthNews {
  series: RadarSeries[];
  films: RadarFilm[];
  /** Molto seguiti, ma per ora solo al cinema. */
  cinema: RadarFilm[];
}

const DAY_MS = 86_400_000;
/** Le 19 italiane: la domenica per le serie, il 15 del mese per i titoli che mancano. */
const HOUR = 19;
const MONTH_DAY = 15;
/** Se il bot o Plex erano spenti si recupera, ma non quando la notizia è ormai vecchia. */
const LATE_DAYS: Record<RadarKind, number> = { week: 2, month: 7 };
const SOON_DAYS = 30;

const LIMITS = { mine: 8, fresh: 5, seasons: 5, episodes: 3, soon: 5 };
const KNOWN_VOTES = 50;
const FOLLOWED_VOTES = 100;
export const GOOD_VOTE = 7;

export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

const dayOf = (time: number): string => {
  const { year, month, day } = romeDate(time);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
};

/** Il giorno dell'ultimo appuntamento già passato, che fa anche da nome del messaggio. */
export const lastAppointment = (kind: RadarKind, now: number): string => {
  const today = dayOf(now);
  const passed = romeDate(now).hour < HOUR ? addDays(today, -1) : today;
  if (kind === 'week') {
    return addDays(passed, -new Date(passed).getUTCDay());
  }
  const back =
    Number(passed.slice(8)) >= MONTH_DAY ? passed : addDays(`${passed.slice(0, 7)}-01`, -1);
  return `${back.slice(0, 7)}-${MONTH_DAY}`;
};

export const isTimeFor = (kind: RadarKind, now: number, done: string | undefined): boolean => {
  const appointment = lastAppointment(kind, now);
  return (done ?? '') < appointment && dayOf(now) <= addDays(appointment, LATE_DAYS[kind]);
};

/** Sette giorni da domani: la domenica sera coincide con la settimana che comincia. */
export const weekFrom = (now: number) => {
  const from = addDays(dayOf(now), 1);
  return { from, to: addDays(from, 6) };
};

/** Fin dove conviene conoscere le puntate di una serie. */
export const horizon = (from: string): string => addDays(from, SOON_DAYS);

const byDate = (a: SeriesNews, b: SeriesNews) =>
  a.episode.date.localeCompare(b.episode.date) || b.series.popularity - a.series.popularity;

/** I più popolari tra tutti, poi in ordine di uscita. */
const best = (items: SeriesNews[], limit: number): SeriesNews[] =>
  items
    .toSorted((a, b) => b.series.popularity - a.series.popularity)
    .slice(0, limit)
    .toSorted(byDate);

const available = ({ series }: SeriesNews) => series.major || Boolean(series.italian);

export interface Ownership {
  owned: ReadonlySet<number>;
  wanted: ReadonlySet<number>;
  hidden: ReadonlySet<number>;
}

/** Da oltre cento serie in una settimana alle poche per cui vale la pena di essere pronti. */
export const chooseWeek = (
  all: RadarSeries[],
  { owned, wanted, hidden }: Ownership,
  { from, to }: { from: string; to: string }
): WeekNews => {
  const first = (series: RadarSeries, since: string, until: string, premiere = false) =>
    series.episodes
      .filter(({ date, episode }) => date >= since && date <= until && (!premiere || episode === 1))
      .toSorted((a, b) => a.date.localeCompare(b.date) || a.episode - b.episode)
      .at(0);
  const during = all.flatMap((series): SeriesNews[] => {
    const episode = first(series, from, to);
    return episode ? [{ series, episode }] : [];
  });
  const isMine = ({ tmdb }: RadarSeries) => owned.has(tmdb) || wanted.has(tmdb);
  const others = during.filter(
    ({ series }) => !isMine(series) && !series.minor && !hidden.has(series.tmdb)
  );
  const mine = during
    .filter(({ series }) => isMine(series))
    .map((item) => (owned.has(item.series.tmdb) ? item : { ...item, wanted: true }));
  return {
    from,
    to,
    mine: mine.toSorted(byDate).slice(0, LIMITS.mine),
    // Una serie mai vista non ha voti: garantisce solo la piattaforma che la produce.
    fresh: best(
      others.filter(
        ({ series, episode }) => series.major && episode.season === 1 && episode.episode === 1
      ),
      LIMITS.fresh
    ),
    seasons: best(
      others.filter(
        (item) =>
          available(item) &&
          item.episode.season > 1 &&
          item.episode.episode === 1 &&
          item.series.votes >= KNOWN_VOTES
      ),
      LIMITS.seasons
    ),
    episodes: best(
      others.filter(
        (item) =>
          available(item) &&
          item.episode.episode > 1 &&
          item.series.votes >= FOLLOWED_VOTES &&
          item.series.vote >= GOOD_VOTE
      ),
      LIMITS.episodes
    ),
    soon: all
      .flatMap((series): SeriesNews[] => {
        const episode = isMine(series) && first(series, addDays(to, 1), horizon(from), true);
        return episode ? [{ series, episode, wanted: !owned.has(series.tmdb) }] : [];
      })
      .toSorted(byDate)
      .slice(0, LIMITS.soon),
  };
};
