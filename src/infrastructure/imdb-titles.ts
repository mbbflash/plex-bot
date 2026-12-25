import type { ContentType } from '../domain/content-type';
import type { TitleCatalog, TitleDetails, TitleMatch, TitleRef } from '../domain/title-catalog';

const TIMEOUT_MS = 5_000;
const MAX_MATCHES = 6;
const types: Record<string, ContentType> = {
  feature: 'movie',
  'TV movie': 'movie',
  'TV special': 'movie',
  'TV series': 'series',
  'TV mini-series': 'series',
};

const get: typeof fetch = (...request) => fetch(...request);

/** Le locandine arrivano come `[url, larghezza, altezza]`. */
const posterUrl = (image: unknown): string | undefined => {
  const url: unknown = Array.isArray(image) ? image[0] : undefined;
  return typeof url === 'string' && url.startsWith('https://') ? url : undefined;
};

const toMatch = (value: unknown): TitleMatch | undefined => {
  const item = (value ?? {}) as Record<string, unknown>;
  const type = types[String(item.q)];
  if (!type || typeof item.l !== 'string' || !/^tt\d+$/.test(String(item.id))) {
    return undefined;
  }
  const poster = posterUrl(item.i);
  return {
    ref: { type, imdb: String(item.id) },
    title: item.l,
    ...(Number.isSafeInteger(item.y) ? { year: Number(item.y) } : {}),
    ...(poster ? { poster } : {}),
  };
};

/**
 * Suggerimenti pubblici di IMDb, la stessa fonte usata da name-to-imdb. Non serve una chiave, ma
 * i titoli sono spesso in inglese e non dicono quali stagioni sono uscite.
 */
export class ImdbTitles implements TitleCatalog {
  constructor(private readonly fetcher: typeof fetch = get) {}

  async search(text: string): Promise<TitleMatch[] | undefined> {
    const term = text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[/?#]/g, ' ')
      .toLowerCase()
      .trim();
    if (!term) {
      return [];
    }
    const fetcher = this.fetcher;
    try {
      const response = await fetcher(
        `https://sg.media-imdb.com/suggests/${encodeURIComponent([...term][0])}/${encodeURIComponent(term)}.json`,
        { signal: AbortSignal.timeout(TIMEOUT_MS) }
      );
      if (!response.ok) {
        return undefined;
      }
      // La risposta è JSONP: il JSON sta tra la prima e l'ultima parentesi graffa.
      const body = await response.text();
      const data = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)) as {
        d?: unknown;
      };
      return (Array.isArray(data.d) ? data.d : [])
        .map(toMatch)
        .filter((match) => match !== undefined)
        .slice(0, MAX_MATCHES);
    } catch {
      return undefined;
    }
  }

  async details(ref: TitleRef): Promise<TitleDetails | undefined> {
    const { imdb } = ref;
    if (!imdb) {
      return undefined;
    }
    const match = (await this.search(imdb))?.find((item) => item.ref.imdb === imdb);
    return match && { ...match, ref: { ...match.ref, imdb } };
  }
}
