import { ExpiringCache } from '../domain/expiring-cache';
import nameToImdb from 'name-to-imdb';
import {
  AvailableLocalizedContentMetadata,
  LocalizedContentMetadata,
  LocalizedMetadataProvider,
  metadataUnavailable,
} from '../domain/content-metadata';
import type { ContentType } from '../domain/content-type';

export type { ContentType } from '../domain/content-type';
export type FindContent = (name: string, type: ContentType) => Promise<string | undefined>;

export type NameToImdbClient = typeof nameToImdb;

interface ImdbMeta {
  id?: unknown;
  name?: unknown;
  year?: unknown;
  type?: unknown;
}

interface ImdbInfo {
  meta?: ImdbMeta;
}

const IMDB_ID = /^tt\d{7,8}$/;
const IMDB_TIMEOUT_MS = 5_000;
const movieTypes = new Set(['feature', 'TV special']);
const seriesTypes = new Set(['TV series', 'TV mini-series']);

const expectedImdbType = (value: unknown, type: ContentType): boolean =>
  typeof value === 'string' && (type === 'movie' ? movieTypes : seriesTypes).has(value);

const normalizedYear = (value: unknown): number | undefined => {
  const year = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(year) && year >= 1_000 && year <= 9_999 ? year : undefined;
};

const callNameToImdb = (
  client: NameToImdbClient,
  name: string,
  type: ContentType,
  timeoutMs: number
): Promise<{ id?: string; info?: ImdbInfo }> =>
  new Promise((resolve) => {
    let settled = false;
    const finish = (result: { id?: string; info?: ImdbInfo }) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(result);
      }
    };
    const timer = setTimeout(() => finish({}), timeoutMs);
    try {
      client({ name, type, providers: ['imdbFind'] }, (error, result, info) => {
        if (error || !result || !IMDB_ID.test(result)) {
          finish({});
          return;
        }
        finish({ id: result, info: info as ImdbInfo | undefined });
      });
    } catch {
      finish({});
    }
  });

const metadataFrom = (
  id: string,
  info: ImdbInfo | undefined,
  type: ContentType,
  now: () => Date
): LocalizedContentMetadata => {
  const meta = info?.meta;
  const title = typeof meta?.name === 'string' ? meta.name.trim() : '';
  if (!meta || meta.id !== id || !title || !expectedImdbType(meta.type, type)) {
    return metadataUnavailable();
  }
  const year = normalizedYear(meta.year);
  return {
    status: 'available',
    title,
    ...(year === undefined ? {} : { year }),
    contentType: type,
    acquiredAt: now().toISOString(),
  };
};

export class ImdbAdapter implements LocalizedMetadataProvider {
  private readonly metadataCache = new ExpiringCache<LocalizedContentMetadata>(256, () =>
    this.now().valueOf()
  );

  constructor(
    private readonly client: NameToImdbClient = nameToImdb,
    private readonly timeoutMs = IMDB_TIMEOUT_MS,
    private readonly now: () => Date = () => new Date()
  ) {}

  async search(name: string, type: ContentType): Promise<string | undefined> {
    const result = await callNameToImdb(this.client, name, type, this.timeoutMs);
    if (!result.id) {
      return undefined;
    }
    const metadata = metadataFrom(result.id, result.info, type, this.now);
    if (metadata.status === 'available') {
      this.metadataCache.set(result.id, metadata, 24 * 60 * 60_000);
    }
    return result.id;
  }

  cached(imdbId: string, type: ContentType): AvailableLocalizedContentMetadata | undefined {
    const cached = this.metadataCache.get(imdbId);
    return cached?.status === 'available' && cached.contentType === type ? cached : undefined;
  }

  async find(value: string, type: ContentType): Promise<LocalizedContentMetadata> {
    const id = value.match(/tt\d{7,8}/)?.[0];
    if (!id || !IMDB_ID.test(id)) {
      return metadataUnavailable();
    }
    const cached = this.cached(id, type);
    if (cached) {
      return cached;
    }
    const result = await callNameToImdb(this.client, id, type, this.timeoutMs);
    if (result.id !== id) {
      return metadataUnavailable();
    }
    const metadata = metadataFrom(id, result.info, type, this.now);
    if (metadata.status === 'available') {
      this.metadataCache.set(id, metadata, 24 * 60 * 60_000);
    }
    return metadata;
  }
}

export const imdbAdapter = new ImdbAdapter();
export const imdbMetadataProvider: LocalizedMetadataProvider = imdbAdapter;

/** Converte l'API callback-based di name-to-imdb in una Promise usabile dagli handler. */
export const findContent: FindContent = (name, type) => imdbAdapter.search(name, type);
