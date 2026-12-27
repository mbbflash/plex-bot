import { runWithConcurrency } from '../../domain/concurrency';
import { addDays, GOOD_VOTE, horizon, type RadarFilm } from '../../domain/radar';
import type { RadarRun, SqlRadar } from '../../infrastructure/sql-radar';
import type { RadarCatalog, RadarEntry } from '../../infrastructure/tmdb-radar';

/** Una scheda può richiedere due chiamate, e ogni esecuzione ne ha 50 e pochi millisecondi. */
const FIND_BATCH = 40;
const PAGE_BATCH = 15;
const PARALLEL = 5;

const LIST_SIZE = 5;
const CINEMA_SIZE = 2;
const CINEMA_DAYS = 90;
const SERIES_VOTES = 100;
const FILM_VOTES = 300;
/** I primissimi restano in gara per "solo al cinema" anche con un voto più basso. */
const TOP_FILMS = 5;

interface Library {
  movie: { has(imdb: string): boolean };
  series: { has(imdb: string): boolean; keys(): Iterable<string> };
}

export interface RadarSources {
  store: SqlRadar;
  catalog: RadarCatalog;
  /** L'ultima lettura di Plex; `undefined` se manca o è troppo vecchia. */
  library: () => Library | undefined;
  /** Serie chieste o seguite dagli utenti, con il codice IMDb. */
  wanted: () => Promise<string[]>;
  now: number;
}

const readLibrary = ({ library }: RadarSources): Library => {
  const read = library();
  if (!read) {
    throw new Error('Plex library unavailable');
  }
  return read;
};

/** Legge le schede poche alla volta e le restituisce nello stesso ordine. */
const inOrder = async <Item, Value>(
  items: Item[],
  read: (item: Item) => Promise<Value>
): Promise<Value[]> => {
  const found: Value[] = [];
  await runWithConcurrency(
    items.map((item, index) => async () => {
      found[index] = await read(item);
    }),
    PARALLEL
  );
  return found;
};

const idsOf = (entries: RadarEntry[]) => [...new Set(entries.map(({ tmdb }) => tmdb))];

/** Prima i numeri di TMDB delle serie su Plex e di quelle chieste, poi le uscite di tutti. */
const listWeek = async (run: RadarRun, sources: RadarSources): Promise<void> => {
  const { store, catalog, now } = sources;
  const library = [...readLibrary(sources).series.keys()];
  const wanted = await sources.wanted();
  const ids = store.ids(now);
  const unknown = [...new Set([...library, ...wanted])].filter((imdb) => !ids.has(imdb));
  if (unknown.length) {
    const batch = unknown.slice(0, FIND_BATCH);
    const found = await inOrder(batch, (imdb) => catalog.findSeries(imdb));
    store.saveIds(new Map(batch.map((imdb, index) => [imdb, found[index]])), now);
    return;
  }
  const known = (list: string[]) =>
    list.map((imdb) => ids.get(imdb) ?? 0).filter((tmdb) => tmdb > 0);
  const owned = new Set(known(library));
  run.owned = [...owned];
  run.wanted = known(wanted).filter((tmdb) => !owned.has(tmdb));
  // La ricerca per data dimentica qualche serie in corso: le più seguite si guardano comunque.
  const followed = (await catalog.trending('tv')).filter(({ votes }) => votes >= SERIES_VOTES);
  const released = [...(await catalog.weekSeries(run.from, run.to)), ...followed].filter(
    ({ minor }) => !minor
  );
  run.series = [...new Set([...run.owned, ...run.wanted, ...idsOf(released)])];
  run.listed = true;
};

const addWeekSeries = async (run: RadarRun, { catalog }: RadarSources): Promise<void> => {
  const owned = new Set(run.owned);
  const until = horizon(run.from);
  const batch = run.series.splice(0, PAGE_BATCH);
  for (const series of await inOrder(batch, (tmdb) =>
    catalog.series(tmdb, run.from, !owned.has(tmdb))
  )) {
    if (series?.episodes.some(({ date }) => date <= until)) {
      run.week.push(series);
    }
  }
};

const listMonth = async (run: RadarRun, { catalog, store }: RadarSources): Promise<void> => {
  const hidden = store.hidden();
  run.series = idsOf(
    (await catalog.trending('tv')).filter(
      ({ tmdb, vote, votes, minor }) =>
        !minor && vote >= GOOD_VOTE && votes >= SERIES_VOTES && !hidden.has(`s${tmdb}`)
    )
  );
  run.films = idsOf(
    (await catalog.trending('movie')).filter(
      ({ tmdb, vote, votes }, index) =>
        votes >= FILM_VOTES && (vote >= GOOD_VOTE || index < TOP_FILMS) && !hidden.has(`m${tmdb}`)
    )
  );
  run.listed = true;
};

const addSeries = async (run: RadarRun, sources: RadarSources): Promise<void> => {
  const { series: owned } = readLibrary(sources);
  const { series } = run.month;
  const batch = run.series.splice(0, PAGE_BATCH);
  const found = await inOrder(batch, (tmdb) => sources.catalog.series(tmdb, run.from, true));
  for (const item of found) {
    // Senza codice IMDb non si può dire che su Plex manchi.
    const missing = item?.imdb && !owned.has(item.imdb);
    if (missing && !item.minor && (item.major || item.italian) && series.length < LIST_SIZE) {
      series.push(item);
    }
  }
  if (series.length >= LIST_SIZE) {
    run.series = [];
  }
};

const addFilms = async (run: RadarRun, sources: RadarSources): Promise<void> => {
  const { movie: owned } = readLibrary(sources);
  const { films, cinema } = run.month;
  const oldest = addDays(run.from, -CINEMA_DAYS);
  const inCinemas = ({ released }: RadarFilm) =>
    released !== undefined && released >= oldest && released < run.from;
  const batch = run.films.splice(0, PAGE_BATCH);
  for (const film of await inOrder(batch, (tmdb) => sources.catalog.film(tmdb))) {
    if (!film?.imdb || owned.has(film.imdb)) {
      continue;
    }
    if (film.italian && film.vote >= GOOD_VOTE && films.length < LIST_SIZE) {
      films.push(film);
    } else if (!film.italian && inCinemas(film) && cinema.length < CINEMA_SIZE) {
      cinema.push(film);
    }
  }
  if (films.length >= LIST_SIZE && cinema.length >= CINEMA_SIZE) {
    run.films = [];
  }
};

/** Aggiunge un pezzo al messaggio in preparazione; `false` quando non manca più niente. */
export const collect = async (run: RadarRun, sources: RadarSources): Promise<boolean> => {
  const week = run.kind === 'week';
  if (!run.listed) {
    await (week ? listWeek : listMonth)(run, sources);
  } else if (run.series.length) {
    await (week ? addWeekSeries : addSeries)(run, sources);
  } else if (run.films.length) {
    await addFilms(run, sources);
  } else {
    return false;
  }
  return true;
};
