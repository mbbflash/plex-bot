import { romeDate } from './rome-date';
import {
  filmIds,
  isFilmSeen,
  showId,
  type SeenTitles,
  type Viewing,
  type ViewingLibrary,
} from './viewing';

export const DAY_MS = 86_400_000;
export const periodDays = { w: 7, m: 30, y: 365 } as const;
export type Period = keyof typeof periodDays;

const TOP = 5;
/** Con meno visioni il giorno e l'ora di punta sarebbero un caso. */
const ENOUGH_FOR_HABITS = 10;
const IDLE_DAYS = 90;
const UNWATCHED_DAYS = 180;
const REQUESTED_DAYS = 30;
const PAUSED_DAYS = 60;

export interface PersonStats {
  name: string;
  minutes: number;
  films: number;
  episodes: number;
}

export interface PeriodStats {
  minutes: number;
  /** Il periodo precedente, lungo uguale; manca per l'anno, che Plex rilegge una volta sola. */
  before?: number;
  films: number;
  episodes: number;
  people: PersonStats[];
  topFilms: { title: string; people: number }[];
  topShows: { title: string; people: number; episodes: number }[];
  /** Giorno della settimana, domenica 0, e prima delle due ore più usate. */
  habits?: { weekday: number; hour: number };
}

export interface TidyStats {
  unwatchedFilms: { title: string; bytes: number }[];
  /** Serie di cui nessuno ha mai finito un episodio. */
  unwatchedShows: string[];
  requested: { title: string; addedAt: number }[];
  paused: { title: string; seen: number; episodes: number }[];
}

export interface ViewingSummary {
  readAt: number;
  /** Presente se le visioni dell'anno erano troppe per leggerle tutte. */
  countedSince?: number;
  periods: Record<Period, PeriodStats>;
  /** Chi non guarda da mesi; senza data se nell'ultimo anno non risulta nulla. */
  idle: { name: string; last?: number }[];
  tidy: TidyStats;
}

export interface ViewingInput {
  now: number;
  /** Dell'ultimo anno. */
  viewings: Viewing[];
  countedSince?: number;
  library: ViewingLibrary;
  accounts: Map<number, string>;
  seen: SeenTitles;
  /** Identificativi IMDb dei titoli chiesti al bot. */
  requested: Set<string>;
}

type Timed = Viewing & { minutes: number };

const average = (values: (number | undefined)[], fallback: number): number => {
  const known = values.filter((value) => value !== undefined);
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : fallback;
};

/** Titolo e data come nella libreria: nella cronologia possono mancare o essere di prima. */
const named = (viewings: Viewing[], { films }: ViewingLibrary): Viewing[] => {
  const byKey = new Map(films.map((film) => [film.key, film]));
  return viewings.map((viewing) => {
    const film = viewing.episode ? undefined : byKey.get(viewing.key ?? '');
    return film ? { ...viewing, title: film.title, released: film.released } : viewing;
  });
};

/** Plex non dice quanto è durata una visione: si usa la durata del titolo, o quella media. */
const withMinutes = (viewings: Viewing[], { films, shows }: ViewingLibrary): Timed[] => {
  const filmMinutes = new Map(
    films.flatMap((film) => filmIds(film).map((id) => [id, film.minutes] as const))
  );
  const showMinutes = new Map(shows.map(({ title, minutes }) => [showId(title), minutes]));
  const usualFilm = average(
    films.map(({ minutes }) => minutes),
    110
  );
  const usualEpisode = average([...showMinutes.values()], 40);
  return viewings.map((viewing) => ({
    ...viewing,
    minutes: viewing.episode
      ? (showMinutes.get(showId(viewing.episode.show)) ?? usualEpisode)
      : (filmIds(viewing)
          .map((id) => filmMinutes.get(id))
          .find((minutes) => minutes !== undefined) ?? usualFilm),
  }));
};

const grouped = <Item, Key>(items: Item[], key: (item: Item) => Key): Map<Key, Item[]> => {
  const groups = new Map<Key, Item[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) {
      group.push(item);
    } else {
      groups.set(key(item), [item]);
    }
  }
  return groups;
};

const total = (viewings: Timed[]) => viewings.reduce((sum, { minutes }) => sum + minutes, 0);
const peopleIn = (viewings: Timed[]) => new Set(viewings.map(({ account }) => account)).size;

const busiest = (values: number[]) => values.indexOf(Math.max(...values));

const habits = (viewings: Timed[]): PeriodStats['habits'] => {
  if (viewings.length < ENOUGH_FOR_HABITS) {
    return undefined;
  }
  const weekdays = Array.from({ length: 7 }, () => 0);
  const hours = Array.from({ length: 24 }, () => 0);
  for (const { at, minutes } of viewings) {
    const { year, month, day, hour } = romeDate(at);
    weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] += minutes;
    hours[hour] += minutes;
  }
  return {
    weekday: busiest(weekdays),
    hour: busiest(hours.map((value, hour) => value + hours[(hour + 1) % 24])),
  };
};

/** In ordine di persone, poi di visioni: chi rivede dieci volte lo stesso film conta una volta. */
const ranking = (viewings: Timed[], key: (viewing: Timed) => string) =>
  [...grouped(viewings, key).values()]
    .map((group) => ({ group, people: peopleIn(group) }))
    .toSorted((a, b) => b.people - a.people || b.group.length - a.group.length)
    .slice(0, TOP);

const personName = (accounts: Map<number, string>, account: number) =>
  accounts.get(account) || 'Persona senza nome';

const periodStats = (
  viewings: Timed[],
  accounts: Map<number, string>
): Omit<PeriodStats, 'before'> => {
  const films = viewings.filter(({ episode }) => !episode);
  const episodes = viewings.filter(({ episode }) => episode);
  return {
    minutes: total(viewings),
    films: films.length,
    episodes: episodes.length,
    people: [...grouped(viewings, ({ account }) => account)]
      .map(([account, group]) => ({
        name: personName(accounts, account),
        minutes: total(group),
        films: group.filter(({ episode }) => !episode).length,
        episodes: group.filter(({ episode }) => episode).length,
      }))
      .toSorted((a, b) => b.minutes - a.minutes),
    topFilms: ranking(
      films.filter(({ title }) => title),
      (viewing) => filmIds({ ...viewing, key: undefined })[0]
    ).map(({ group, people }) => ({ title: group[0].title, people })),
    topShows: ranking(episodes, ({ episode }) => showId(episode!.show)).map(
      ({ group, people }) => ({
        title: group[0].episode!.show,
        people,
        episodes: group.length,
      })
    ),
    habits: habits(viewings),
  };
};

const idlePeople = (
  viewings: Viewing[],
  accounts: Map<number, string>,
  now: number
): ViewingSummary['idle'] => {
  const last = new Map<number, number>();
  for (const { account, at } of viewings) {
    last.set(account, Math.max(last.get(account) ?? 0, at));
  }
  return [...accounts]
    .map(([account, name]) => ({ name, last: last.get(account) }))
    .filter((person) => (person.last ?? 0) < now - IDLE_DAYS * DAY_MS)
    .toSorted((a, b) => (b.last ?? 0) - (a.last ?? 0));
};

const tidyStats = ({ now, library, seen, requested }: ViewingInput): TidyStats => {
  const olderThan = (days: number) => (item: { addedAt: number }) =>
    item.addedAt < now - days * DAY_MS;
  const films = library.films.filter((film) => !isFilmSeen(seen, film));
  const shows = library.shows.filter(({ title }) => !seen.shows.has(showId(title)));
  return {
    unwatchedFilms: films
      .filter(olderThan(UNWATCHED_DAYS))
      .toSorted((a, b) => b.bytes - a.bytes)
      .map(({ title, bytes }) => ({ title, bytes })),
    unwatchedShows: shows.filter(olderThan(UNWATCHED_DAYS)).map(({ title }) => title),
    requested: [...films, ...shows]
      .filter(({ imdb }) => imdb && requested.has(imdb))
      .filter(olderThan(REQUESTED_DAYS))
      .toSorted((a, b) => a.addedAt - b.addedAt)
      .map(({ title, addedAt }) => ({ title, addedAt })),
    paused: library.shows
      .flatMap(({ title, episodes }) => {
        const show = seen.shows.get(showId(title));
        return show && show.last < now - PAUSED_DAYS * DAY_MS && show.episodes.size < episodes
          ? [{ title, seen: show.episodes.size, episodes }]
          : [];
      })
      .toSorted((a, b) => b.episodes - b.seen - (a.episodes - a.seen)),
  };
};

/** Tutto ciò che si può chiedere, già pronto: chi apre le statistiche non fa rileggere Plex. */
export const summarizeViewings = (input: ViewingInput): ViewingSummary => {
  const { now, accounts } = input;
  const timed = withMinutes(named(input.viewings, input.library), input.library);
  const between = (from: number, to: number) =>
    timed.filter(({ at }) => at > now - from * DAY_MS && at <= now - to * DAY_MS);
  const stats = (days: number, compare: boolean): PeriodStats => ({
    ...periodStats(between(days, 0), accounts),
    ...(compare && { before: total(between(days * 2, days)) }),
  });
  return {
    readAt: now,
    countedSince: input.countedSince,
    periods: {
      w: stats(periodDays.w, true),
      m: stats(periodDays.m, true),
      y: stats(periodDays.y, false),
    },
    idle: idlePeople(input.viewings, accounts, now),
    tidy: tidyStats(input),
  };
};
