import type { ContentType } from '../domain/content-type';
import { validAirDate } from '../domain/calendar-day';
import type { SeriesProgress } from '../domain/new-episodes';
import { ExpiringCache } from '../domain/expiring-cache';
import { boundedText } from './bounded-body';
import { globalFetch } from './global-fetch';
import type {
  ReleasedSeason,
  TitleCatalog,
  TitleDetails,
  TitleMatch,
  TitleRef,
} from '../domain/title-catalog';

type Json = Record<string, unknown>;

const TIMEOUT_MS = 5_000;
const CACHE_MS = 15 * 60_000;
const MAX_MATCHES = 10;
const MAX_BYTES = 4 * 1024 * 1024;
const ENDED = new Set(['Ended', 'Canceled']);
const ONGOING = new Set(['Returning Series', 'In Production']);

const record = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const records = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record) : []);
const whole = (value: unknown): number | undefined =>
  Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : undefined;

const toMatch = (item: Json, type: ContentType): TitleMatch | undefined => {
  const title = type === 'movie' ? item.title : item.name;
  const tmdb = whole(item.id);
  if (typeof title !== 'string' || !title || !tmdb) {
    return undefined;
  }
  const date = String((type === 'movie' ? item.release_date : item.first_air_date) ?? '');
  const year = date.match(/^\d{4}/)?.[0];
  return {
    ref: { type, tmdb },
    title,
    ...(year ? { year: Number(year) } : {}),
  };
};

/** Le voci senza data né locandina sono segnaposto, non titoli che qualcuno cerca. */
const isDescribed = (item: Json): boolean =>
  /^\d{4}/.test(String(item.release_date ?? item.first_air_date ?? '')) ||
  typeof item.poster_path === 'string';

/**
 * Stagioni uscite ricavate dalla sola scheda della serie: l'elenco degli episodi di ogni stagione
 * peserebbe centinaia di KB, troppo per i millisecondi di calcolo disponibili.
 */
const MAX_EPISODES = 10_000;
export const releasedSeasons = (series: Json): ReleasedSeason[] | undefined => {
  const last = record(series.last_episode_to_air);
  const lastSeason = whole(last.season_number);
  const lastEpisode = whole(last.episode_number);
  if (!lastSeason || !lastEpisode) {
    return undefined;
  }
  const seasons = records(series.seasons).flatMap((item) => {
    const season = whole(item.season_number);
    const count = whole(item.episode_count);
    if (!season || !count || count > MAX_EPISODES || season > lastSeason) {
      return [];
    }
    return [{ season, episodes: season === lastSeason ? Math.min(count, lastEpisode) : count }];
  });
  return seasons.length ? seasons.toSorted((a, b) => a.season - b.season) : undefined;
};

/** `undefined` quando la scheda non dice che cosa è uscito. */
export const seriesProgress = (series: Json): SeriesProgress | undefined => {
  const last = record(series.last_episode_to_air).air_date;
  const released = releasedSeasons(series);
  if (!released || !validAirDate(last)) {
    return undefined;
  }
  return {
    ended: ENDED.has(String(series.status)),
    last,
    seasons: records(series.seasons)
      .flatMap(({ season_number, episode_count, air_date }) => {
        const season = whole(season_number);
        const planned = whole(episode_count);
        return season && planned && planned <= MAX_EPISODES
          ? [
              {
                season,
                planned,
                released: released.find((item) => item.season === season)?.episodes ?? 0,
                ...(validAirDate(air_date) ? { from: air_date } : {}),
              },
            ]
          : [];
      })
      .toSorted((a, b) => a.season - b.season),
  };
};

/** Titoli in italiano da The Movie Database. */
export class TmdbTitles implements TitleCatalog {
  private readonly cache = new ExpiringCache<Json>(128);

  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = globalFetch
  ) {}

  private async read(path: string): Promise<Json> {
    const cached = this.cache.get(path);
    if (cached) {
      return cached;
    }
    const fetcher = this.fetcher;
    const response = await fetcher(`https://api.themoviedb.org/3/${path}`, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    if (!response.ok) {
      throw new Error('Title catalog unavailable');
    }
    const value = record(JSON.parse(await boundedText(response, MAX_BYTES)));
    this.cache.set(path, value, CACHE_MS);
    return value;
  }

  private async byImdb(imdb: string): Promise<TitleMatch[]> {
    const found = await this.read(`find/${imdb}?external_source=imdb_id&language=it-IT`);
    return [
      ...records(found.movie_results).map((item) => toMatch(item, 'movie')),
      ...records(found.tv_results).map((item) => toMatch(item, 'series')),
    ]
      .filter((match) => match !== undefined)
      .map((match) => ({ ...match, ref: { ...match.ref, imdb } }));
  }

  async search(text: string): Promise<TitleMatch[] | undefined> {
    try {
      if (/^tt\d{1,10}$/.test(text)) {
        return await this.byImdb(text);
      }
      const query = encodeURIComponent(text);
      const data = await this.read(
        `search/multi?query=${query}&language=it-IT&include_adult=false&page=1`
      );
      return records(data.results)
        .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
        .filter(isDescribed)
        .map((item) => toMatch(item, item.media_type === 'movie' ? 'movie' : 'series'))
        .filter((match) => match !== undefined)
        .slice(0, MAX_MATCHES);
    } catch {
      return undefined;
    }
  }

  async details(ref: TitleRef): Promise<TitleDetails | undefined> {
    try {
      const tmdb =
        ref.tmdb ??
        (ref.imdb && (await this.byImdb(ref.imdb)).find((m) => m.ref.type === ref.type)?.ref.tmdb);
      if (!tmdb) {
        return undefined;
      }
      const data = await this.read(
        `${ref.type === 'movie' ? 'movie' : 'tv'}/${tmdb}?language=it-IT&append_to_response=external_ids`
      );
      const known = record(data.external_ids).imdb_id;
      if (ref.imdb && typeof known === 'string' && known && known !== ref.imdb) {
        // Un pulsante non può dare a un titolo il nome di un altro.
        return undefined;
      }
      const imdb = ref.imdb ?? known;
      const match = toMatch(data, ref.type);
      if (!match || typeof imdb !== 'string' || !/^tt\d{1,10}$/.test(imdb)) {
        return undefined;
      }
      const seasons = ref.type === 'series' ? releasedSeasons(data) : undefined;
      return {
        ...match,
        ref: { type: ref.type, imdb, tmdb },
        ...(seasons ? { seasons } : {}),
        ...(ref.type === 'series' ? { ongoing: ONGOING.has(String(data.status)) } : {}),
      };
    } catch {
      return undefined;
    }
  }
}
