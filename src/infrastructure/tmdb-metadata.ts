import type { TmdbEnvironment } from '../config/environment';
import {
  ContentType,
  LocalizedContentMetadata,
  LocalizedMetadataProvider,
  metadataUnavailable,
} from '../domain/content-metadata';
import { requireImdbId } from '../domain/imdb-identity';
import { TmdbClient, TmdbFindClient } from './tmdb-client';

export const TMDB_METADATA_TTL_MS = 24 * 60 * 60 * 1_000;

type TmdbResult = Record<string, unknown>;

const nonEmptyString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized || undefined;
};

const yearFromDate = (value: unknown): number | undefined => {
  const text = nonEmptyString(value);
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return undefined;
  }
  const date = new Date(`${text}T00:00:00.000Z`);
  return Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== text
    ? undefined
    : date.getUTCFullYear();
};

const firstResult = (payload: unknown, field: string): TmdbResult | undefined => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return undefined;
  }
  const results = (payload as Record<string, unknown>)[field];
  const first = Array.isArray(results) ? results[0] : undefined;
  return first && typeof first === 'object' && !Array.isArray(first)
    ? (first as TmdbResult)
    : undefined;
};

export const normalizeTmdbMetadata = (
  payload: unknown,
  type: ContentType,
  acquiredAt: string
): LocalizedContentMetadata => {
  const isMovie = type === 'movie';
  const result = firstResult(payload, isMovie ? 'movie_results' : 'tv_results');
  if (!result) {
    return metadataUnavailable();
  }
  const title = nonEmptyString(result[isMovie ? 'title' : 'name']);
  const originalTitle = nonEmptyString(result[isMovie ? 'original_title' : 'original_name']);
  const selectedTitle = title ?? originalTitle;
  if (!selectedTitle) {
    return metadataUnavailable();
  }
  const year = yearFromDate(result[isMovie ? 'release_date' : 'first_air_date']);
  return {
    status: 'available',
    title: selectedTitle,
    year,
    contentType: type,
    acquiredAt,
  };
};

export const disabledLocalizedMetadataProvider: LocalizedMetadataProvider = {
  find: async () => metadataUnavailable(),
};

export class CachedTmdbMetadataProvider implements LocalizedMetadataProvider {
  private readonly cache = new Map<
    string,
    { value: LocalizedContentMetadata; expiresAt: number }
  >();
  private readonly inFlight = new Map<string, Promise<LocalizedContentMetadata>>();

  constructor(
    private readonly client: TmdbFindClient,
    private readonly ttlMs = TMDB_METADATA_TTL_MS,
    private readonly now: () => number = Date.now
  ) {}

  async find(value: string, type: ContentType): Promise<LocalizedContentMetadata> {
    let imdbId: string;
    try {
      imdbId = requireImdbId(value);
    } catch {
      return metadataUnavailable();
    }
    const key = `${type}:${imdbId}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) {
      return cached.value;
    }
    const pending = this.inFlight.get(key) ?? this.lookup(key, imdbId, type);
    this.inFlight.set(key, pending);
    return pending;
  }

  private async lookup(
    key: string,
    imdbId: string,
    type: ContentType
  ): Promise<LocalizedContentMetadata> {
    try {
      const payload = await this.client.findByImdbId(imdbId);
      const acquiredAtMs = this.now();
      const metadata = normalizeTmdbMetadata(payload, type, new Date(acquiredAtMs).toISOString());
      if (metadata.status === 'available') {
        this.cache.set(key, { value: metadata, expiresAt: acquiredAtMs + this.ttlMs });
      }
      return metadata;
    } catch {
      return metadataUnavailable();
    } finally {
      this.inFlight.delete(key);
    }
  }
}

export const createLocalizedMetadataProvider = (
  config?: TmdbEnvironment
): LocalizedMetadataProvider =>
  config
    ? new CachedTmdbMetadataProvider(new TmdbClient(config))
    : disabledLocalizedMetadataProvider;
