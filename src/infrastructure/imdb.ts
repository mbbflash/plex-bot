import { ExpiringCache } from '../domain/expiring-cache';
import {
  AvailableLocalizedContentMetadata,
  LocalizedContentMetadata,
  LocalizedMetadataProvider,
  metadataUnavailable,
} from '../domain/content-metadata';
import type { ContentType } from '../domain/content-type';
import { extractImdbId } from '../domain/imdb-identity';
import { searchImdbSuggestions, type ImdbMeta, type ImdbSearch } from './imdb-suggestions';

export type { ContentType } from '../domain/content-type';
export type FindContent = (name: string, type: ContentType) => Promise<string | undefined>;

const IMDB_ID = /^tt\d{7,8}$/;
const IMDB_TIMEOUT_MS = 5_000;
const MISSING_MS = 60_000;
const movieTypes = new Set(['feature', 'TV special']);
const seriesTypes = new Set(['TV series', 'TV mini-series']);

const expectedImdbType = (value: unknown, type: ContentType): boolean =>
  typeof value === 'string' && (type === 'movie' ? movieTypes : seriesTypes).has(value);

const normalizedYear = (value: unknown): number | undefined => {
  const year = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(year) && year >= 1_000 && year <= 9_999 ? year : undefined;
};

/** Un errore o un ritardo di IMDb equivale a nessun risultato. */
const lookup = async (
  search: ImdbSearch,
  name: string,
  type: ContentType,
  timeoutMs: number
): Promise<{ id: string; meta: ImdbMeta } | undefined> => {
  try {
    const meta = await search(name, type, AbortSignal.timeout(timeoutMs));
    const id = String(meta?.id ?? '');
    return meta && IMDB_ID.test(id) ? { id, meta } : undefined;
  } catch {
    return undefined;
  }
};

const metadataFrom = (
  id: string,
  meta: ImdbMeta,
  type: ContentType,
  now: () => Date
): LocalizedContentMetadata => {
  const title = typeof meta.name === 'string' ? meta.name.trim() : '';
  if (meta.id !== id || !title || !expectedImdbType(meta.type, type)) {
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
    private readonly client: ImdbSearch = searchImdbSuggestions,
    private readonly timeoutMs = IMDB_TIMEOUT_MS,
    private readonly now: () => Date = () => new Date()
  ) {}

  async search(name: string, type: ContentType): Promise<string | undefined> {
    const result = await lookup(this.client, name, type, this.timeoutMs);
    if (!result) {
      return undefined;
    }
    const metadata = metadataFrom(result.id, result.meta, type, this.now);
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
    const id = extractImdbId(value);
    if (!id || !IMDB_ID.test(id)) {
      return metadataUnavailable();
    }
    const cached = this.cached(id, type);
    if (cached) {
      return cached;
    }
    if (this.metadataCache.get(`${type}:${id}`)) {
      return metadataUnavailable();
    }
    const result = await lookup(this.client, id, type, this.timeoutMs);
    if (result?.id !== id) {
      // Le pagine dello storico ripetono la stessa ricerca: per un po' vale l'ultima risposta.
      const missing = metadataUnavailable();
      this.metadataCache.set(`${type}:${id}`, missing, MISSING_MS);
      return missing;
    }
    const metadata = metadataFrom(id, result.meta, type, this.now);
    if (metadata.status === 'available') {
      this.metadataCache.set(id, metadata, 24 * 60 * 60_000);
    }
    return metadata;
  }
}

export const imdbAdapter = new ImdbAdapter();
export const imdbMetadataProvider: LocalizedMetadataProvider = imdbAdapter;

/** Ricerca per titolo usata dagli handler. */
export const findContent: FindContent = (name, type) => imdbAdapter.search(name, type);
