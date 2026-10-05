import {
  validAirDate,
  type CatalogSeries,
  type EpisodeCatalog,
  type TvEpisodeCatalog,
} from '../domain/tv-catalog';

/** Each lookup has at most three requests; failures are a manual-selection fallback. */
export class TmdbCatalog implements TvEpisodeCatalog {
  private readonly cache = new Map<string, { expires: number; value: unknown }>();
  constructor(
    private readonly token?: string,
    private readonly fetcher = fetch,
    private readonly now = () => Date.now()
  ) {}

  private async read(path: string): Promise<any> {
    const cached = this.cache.get(path);
    if (cached && cached.expires > this.now()) {
      return cached.value;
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
    const value = await response.json();
    if (this.cache.size >= 256) {
      this.cache.delete(this.cache.keys().next().value!);
    }
    this.cache.set(path, { expires: this.now() + 15 * 60_000, value });
    return value;
  }

  private async identity(imdbId: string): Promise<number> {
    if (!/^tt\d+$/.test(imdbId)) {
      throw new Error('Invalid IMDb');
    }
    const data = await this.read(`find/${imdbId}?external_source=imdb_id`);
    if (
      !Array.isArray(data.tv_results) ||
      data.tv_results.length !== 1 ||
      !Number.isSafeInteger(data.tv_results[0].id)
    ) {
      throw new Error('Ambiguous catalog identity');
    }
    return data.tv_results[0].id;
  }

  async series(imdbId: string): Promise<CatalogSeries | undefined> {
    try {
      const providerId = await this.identity(imdbId);
      const data = await this.read(`tv/${providerId}?language=it-IT`);
      if (!Array.isArray(data.seasons) || typeof data.name !== 'string') {
        return undefined;
      }
      const seasons = data.seasons.map((item: any) => {
        if (!Number.isSafeInteger(item.season_number) || item.season_number < 0) {
          throw new Error('Invalid season');
        }
        return {
          season: item.season_number,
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

  private parseSeason(imdbId: string, season: number, data: any): EpisodeCatalog | undefined {
    if (data.season_number !== season || !Array.isArray(data.episodes)) {
      return undefined;
    }
    const episodes = data.episodes
      .map((item: any) => {
        if (
          item.season_number !== season ||
          !Number.isSafeInteger(item.episode_number) ||
          item.episode_number < 1 ||
          item.episode_number > 10_000
        ) {
          throw new Error('Invalid episode numbering');
        }
        return {
          episode: item.episode_number,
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
