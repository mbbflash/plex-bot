import { boundedText } from './bounded-body';
import {
  validAirDate,
  type CatalogSeries,
  type EpisodeCatalog,
  type TvEpisodeCatalog,
} from '../domain/tv-catalog';
import { ExpiringCache } from '../domain/expiring-cache';
import { globalFetch } from './global-fetch';

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid catalog response');
  }
  return value as Record<string, unknown>;
};

/** Each lookup has at most three requests; failures are a manual-selection fallback. */
export class TmdbCatalog implements TvEpisodeCatalog {
  /** Poche voci: una risposta può essere grande e la memoria del bot è poca. */
  private readonly cache: ExpiringCache<Record<string, unknown>>;
  constructor(
    private readonly token?: string,
    private readonly fetcher = globalFetch,
    private readonly now = () => Date.now()
  ) {
    this.cache = new ExpiringCache(16, now);
  }

  private async read(path: string): Promise<Record<string, unknown>> {
    const cached = this.cache.get(path);
    if (cached) {
      return cached;
    }
    if (!this.token) {
      throw new Error('Catalog unavailable');
    }
    const response = await this.fetcher(`https://api.themoviedb.org/3/${path}`, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
      redirect: 'error',
    });
    if (!response.ok) {
      throw new Error('Catalog unavailable');
    }
    const value = object(JSON.parse(await boundedText(response, 4 * 1024 * 1024)));
    this.cache.set(path, value, 15 * 60_000);
    return value;
  }

  private async identity(imdbId: string): Promise<number> {
    if (!/^tt\d{1,10}$/.test(imdbId)) {
      throw new Error('Invalid IMDb');
    }
    const data = await this.read(`find/${imdbId}?external_source=imdb_id`);
    if (!Array.isArray(data.tv_results) || data.tv_results.length !== 1) {
      throw new Error('Ambiguous catalog identity');
    }
    const id = object(data.tv_results[0]).id;
    if (typeof id !== 'number' || !Number.isSafeInteger(id)) {
      throw new Error('Invalid catalog identity');
    }
    return id;
  }

  async series(imdbId: string): Promise<CatalogSeries | undefined> {
    try {
      const providerId = await this.identity(imdbId);
      const data = await this.read(`tv/${providerId}?language=it-IT`);
      if (!Array.isArray(data.seasons) || typeof data.name !== 'string') {
        return undefined;
      }
      const seasons = data.seasons.map((value: unknown) => {
        const item = object(value);
        const season = item.season_number;
        if (typeof season !== 'number' || !Number.isSafeInteger(season) || season < 0) {
          throw new Error('Invalid season');
        }
        return {
          season,
          ...(validAirDate(item.air_date) ? { airDate: item.air_date } : {}),
        };
      });
      if (new Set(seasons.map((item: { season: number }) => item.season)).size !== seasons.length) {
        return undefined;
      }
      return {
        imdbId,
        providerId,
        title: data.name,
        seasons,
        observedAt: new Date(this.now()).toISOString(),
      };
    } catch {
      return undefined;
    }
  }

  private parseSeason(
    imdbId: string,
    season: number,
    payload: unknown
  ): EpisodeCatalog | undefined {
    const data = object(payload);
    if (data.season_number !== season || !Array.isArray(data.episodes)) {
      return undefined;
    }
    const episodes = data.episodes
      .map((value: unknown) => {
        const item = object(value);
        const episode = item.episode_number;
        if (
          item.season_number !== season ||
          typeof episode !== 'number' ||
          !Number.isSafeInteger(episode) ||
          episode < 1 ||
          episode > 10_000
        ) {
          throw new Error('Invalid episode numbering');
        }
        return {
          episode,
          ...(validAirDate(item.air_date) ? { airDate: item.air_date } : {}),
        };
      })
      .toSorted((a: { episode: number }, b: { episode: number }) => a.episode - b.episode);
    if (
      new Set(episodes.map((item: { episode: number }) => item.episode)).size !== episodes.length
    ) {
      return undefined;
    }
    // TMDB does not prove the conclusion of this individual season.
    return { imdbId, season, episodes, observedAt: new Date(this.now()).toISOString() };
  }

  async season(imdbId: string, season: number): Promise<EpisodeCatalog | undefined> {
    try {
      if (!Number.isSafeInteger(season) || season < 0) {
        return undefined;
      }
      const providerId = await this.identity(imdbId);
      return this.parseSeason(
        imdbId,
        season,
        await this.read(`tv/${providerId}/season/${season}?language=it-IT`)
      );
    } catch {
      return undefined;
    }
  }

  async seasons(imdbId: string, seasons: number[]): Promise<EpisodeCatalog[] | undefined> {
    try {
      if (
        !seasons.length ||
        seasons.length > 20 ||
        seasons.some((n) => !Number.isSafeInteger(n) || n < 0)
      ) {
        return undefined;
      }
      const id = await this.identity(imdbId);
      const appended = seasons.map((n) => `season/${n}`).join(',');
      const data = await this.read(`tv/${id}?append_to_response=${appended}&language=it-IT`);
      const items = seasons.map((n) => this.parseSeason(imdbId, n, data[`season/${n}`]));
      return items.every((item) => !!item) ? (items as EpisodeCatalog[]) : undefined;
    } catch {
      return undefined;
    }
  }
}
