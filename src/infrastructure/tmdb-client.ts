import type { TmdbEnvironment } from '../config/environment';
import { requireImdbId } from '../domain/imdb-identity';
import { TmdbClientError } from './tmdb-client-error';

export { TmdbClientError } from './tmdb-client-error';

const TMDB_API_BASE_URL = 'https://api.themoviedb.org/3/';

type Fetch = typeof fetch;

export interface TmdbFindClient {
  findByImdbId(imdbId: string): Promise<unknown>;
}

export class TmdbClient implements TmdbFindClient {
  constructor(
    private readonly config: TmdbEnvironment,
    private readonly fetcher: Fetch = fetch,
    private readonly timeoutMs = 3_000
  ) {}

  async findByImdbId(value: string): Promise<unknown> {
    const imdbId = requireImdbId(value);
    const url = new URL(`find/${encodeURIComponent(imdbId)}`, TMDB_API_BASE_URL);
    url.searchParams.set('external_source', 'imdb_id');
    url.searchParams.set('language', 'it-IT');
    try {
      const response = await this.fetcher(url, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.config.apiToken}`,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw new TmdbClientError();
      }
      const body: unknown = await response.json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new TmdbClientError();
      }
      return body;
    } catch {
      throw new TmdbClientError();
    }
  }
}
