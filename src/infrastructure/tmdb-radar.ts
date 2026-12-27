import type { SeriesProgress } from '../domain/new-episodes';
import type { AiredEpisode, RadarFilm, RadarSeries } from '../domain/radar';
import { validAirDate } from '../domain/calendar-day';
import { boundedText } from './bounded-body';
import { globalFetch } from './global-fetch';
import { seriesProgress } from './tmdb-titles';

type Json = Record<string, unknown>;

const TIMEOUT_MS = 8_000;
const MAX_BYTES = 2 * 1024 * 1024;

/** Voce di un elenco: basta a scartare i titoli deboli senza leggerne la scheda. */
export interface RadarEntry {
  tmdb: number;
  vote: number;
  votes: number;
  minor: boolean;
}

/** Le letture che servono al radar; un errore interrompe il giro, che riprende più tardi. */
export interface RadarCatalog {
  /** 0 se TMDB non conosce la serie. */
  findSeries(imdb: string): Promise<number>;
  weekSeries(from: string, to: string): Promise<RadarEntry[]>;
  trending(type: 'tv' | 'movie'): Promise<RadarEntry[]>;
  /** `undefined` se la scheda non esiste più. `italian` aggiunge le piattaforme in Italia. */
  series(tmdb: number, from: string, italian: boolean): Promise<RadarSeries | undefined>;
  film(tmdb: number): Promise<RadarFilm | undefined>;
  /** Che cosa è uscito di una serie; `undefined` se TMDB non lo sa. */
  progress(tmdb: number): Promise<SeriesProgress | undefined>;
}

const record = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const records = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record) : []);
const whole = (value: unknown): number | undefined =>
  Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : undefined;
const amount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Reality, talk, notiziari, soap, documentari e programmi per bambini, con i numeri di TMDB. */
const minorGenres = new Set([99, 10762, 10763, 10764, 10766, 10767]);
const minorTypes = new Set(['Reality', 'Talk Show', 'News', 'Documentary', 'Video']);

/** Piattaforme principali per numero di TMDB, nell'ordine in cui nominarle. */
const providers = new Map<number, string>([
  [8, 'Netflix'],
  [119, 'Prime Video'],
  [337, 'Disney+'],
  [350, 'Apple TV'],
  [1899, 'HBO Max'],
  [531, 'Paramount+'],
  [39, 'Sky e NOW'],
  [283, 'Crunchyroll'],
]);

/** Le reti che producono per una piattaforma presente in Italia, con il nome che ha qui. */
const networks: [RegExp, string][] = [
  [/^netflix$/i, 'Netflix'],
  [/^prime video$/i, 'Prime Video'],
  [/^(disney\+|hulu)$/i, 'Disney+'],
  [/^apple tv\+?$/i, 'Apple TV'],
  [/^(hbo|max|hbo max)$/i, 'HBO Max'],
  [/^paramount\+/i, 'Paramount+'],
  [/^(sky (italia|uno|cinema|atlantic|serie|crime)|now)$/i, 'Sky'],
];

const italianOffers = (data: Json): Json =>
  record(record(record(data['watch/providers']).results).IT);

const streaming = (data: Json): string | undefined => {
  const offered = new Set(
    records(italianOffers(data).flatrate).map(({ provider_id }) => provider_id)
  );
  return [...providers].find(([id]) => offered.has(id))?.[1];
};

const digital = (data: Json): string | undefined => {
  const offers = italianOffers(data);
  const subscription = streaming(data);
  if (subscription || records(offers.flatrate).length) {
    return subscription ?? 'in streaming';
  }
  return records(offers.rent).length || records(offers.buy).length
    ? 'noleggio o acquisto'
    : undefined;
};

const origin = (data: Json): Pick<RadarSeries, 'network' | 'major'> => {
  const names = records(data.networks)
    .map(({ name }) => text(name))
    .filter(Boolean);
  for (const name of names) {
    const known = networks.find(([pattern]) => pattern.test(name));
    if (known) {
      return { network: known[1], major: true };
    }
  }
  return { ...(names[0] ? { network: names[0] } : {}), major: false };
};

const imdbOf = (data: Json): { imdb?: string } => {
  const imdb = text(data.imdb_id) || text(record(data.external_ids).imdb_id);
  return /^tt\d{1,12}$/.test(imdb) ? { imdb } : {};
};

const yearOf = (date: unknown): { year?: number } =>
  validAirDate(date) ? { year: Number(date.slice(0, 4)) } : {};

const episodeOf = (item: Json): AiredEpisode | undefined => {
  const season = whole(item.season_number);
  const episode = whole(item.episode_number);
  return season && episode && validAirDate(item.air_date)
    ? { season, episode, date: item.air_date }
    : undefined;
};

const entry = (item: Json): RadarEntry[] => {
  const tmdb = whole(item.id);
  const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
  return tmdb
    ? [
        {
          tmdb,
          vote: amount(item.vote_average),
          votes: amount(item.vote_count),
          minor: genres.some((genre) => minorGenres.has(genre)),
        },
      ]
    : [];
};

export class TmdbRadar implements RadarCatalog {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = globalFetch
  ) {}

  private async read(path: string): Promise<Json | undefined> {
    const response = await this.fetcher(`https://api.themoviedb.org/3/${path}`, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    if (response.status === 404) {
      await response.body?.cancel();
      return undefined;
    }
    if (!response.ok) {
      throw new Error('Catalog unavailable');
    }
    return record(JSON.parse(await boundedText(response, MAX_BYTES)));
  }

  private async pages(path: string, count: number): Promise<RadarEntry[]> {
    const found: RadarEntry[] = [];
    for (let page = 1; page <= count; page += 1) {
      const data = await this.read(`${path}&page=${page}`);
      found.push(...records(data?.results).flatMap(entry));
      if (page >= amount(data?.total_pages)) {
        break;
      }
    }
    return found;
  }

  async findSeries(imdb: string): Promise<number> {
    const data = await this.read(`find/${encodeURIComponent(imdb)}?external_source=imdb_id`);
    return whole(records(data?.tv_results)[0]?.id) ?? 0;
  }

  async progress(tmdb: number): Promise<SeriesProgress | undefined> {
    return seriesProgress((await this.read(`tv/${tmdb}`)) ?? {});
  }

  /** Sette pagine al massimo, dalle più popolari: catalogo italiano e produzioni delle piattaforme. */
  async weekSeries(from: string, to: string): Promise<RadarEntry[]> {
    const aired = `discover/tv?air_date.gte=${from}&air_date.lte=${to}&timezone=Europe%2FRome&sort_by=popularity.desc`;
    const italian = `watch_region=IT&with_watch_monetization_types=flatrate&with_watch_providers=${[...providers.keys()].join('%7C')}`;
    // Netflix, Prime Video, Disney+, Apple TV, HBO, Max, HBO Max, Paramount+ e Hulu.
    const produced =
      'with_networks=213%7C1024%7C2739%7C2552%7C49%7C6783%7C3186%7C8304%7C4330%7C453';
    return [
      ...(await this.pages(`${aired}&${italian}`, 4)),
      ...(await this.pages(`${aired}&${produced}`, 3)),
    ];
  }

  trending(type: 'tv' | 'movie'): Promise<RadarEntry[]> {
    return this.pages(`trending/${type}/week?language=it-IT`, 3);
  }

  async series(tmdb: number, from: string, italian: boolean): Promise<RadarSeries | undefined> {
    const extra = `external_ids${italian ? ',watch/providers' : ''}`;
    const data = await this.read(`tv/${tmdb}?language=it-IT&append_to_response=${extra}`);
    const title = text(data?.name);
    if (!data || !title) {
      return undefined;
    }
    const premieres = records(data.seasons).flatMap(({ season_number, air_date }) => {
      const premiere = episodeOf({ season_number, air_date, episode_number: 1 });
      return premiere && premiere.date >= from ? [premiere] : [];
    });
    const next = await this.nextEpisode(tmdb, data, from);
    const platform = italian ? streaming(data) : undefined;
    return {
      tmdb,
      ...imdbOf(data),
      title,
      ...yearOf(data.first_air_date),
      vote: amount(data.vote_average),
      votes: amount(data.vote_count),
      popularity: amount(data.popularity),
      ...origin(data),
      ...(platform ? { italian: platform } : {}),
      minor:
        minorTypes.has(text(data.type)) ||
        records(data.genres).some(({ id }) => minorGenres.has(Number(id))),
      episodes: [...premieres, ...(next ? [next] : [])],
    };
  }

  /**
   * TMDB dice solo la prossima puntata. La domenica sera può essere quella di stasera, e allora
   * si chiede la data della successiva: è la puntata della settimana che comincia.
   */
  private async nextEpisode(
    tmdb: number,
    data: Json,
    from: string
  ): Promise<AiredEpisode | undefined> {
    const next = episodeOf(record(data.next_episode_to_air));
    if (!next || next.date >= from) {
      return next;
    }
    const after = episodeOf(
      record(await this.read(`tv/${tmdb}/season/${next.season}/episode/${next.episode + 1}`))
    );
    return after && after.date >= from ? after : undefined;
  }

  async film(tmdb: number): Promise<RadarFilm | undefined> {
    const data = await this.read(`movie/${tmdb}?language=it-IT&append_to_response=watch/providers`);
    const title = text(data?.title);
    if (!data || !title) {
      return undefined;
    }
    const italian = digital(data);
    return {
      tmdb,
      ...imdbOf(data),
      title,
      ...yearOf(data.release_date),
      vote: amount(data.vote_average),
      ...(italian ? { italian } : {}),
      ...(validAirDate(data.release_date) ? { released: data.release_date } : {}),
    };
  }
}
