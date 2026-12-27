import type { ContentType } from '../domain/content-type';
import { boundedText } from './bounded-body';
import { globalFetch } from './global-fetch';
import type { TitleCatalog, TitleDetails, TitleMatch, TitleRef } from '../domain/title-catalog';

const MAX_SUGGESTIONS_BYTES = 1024 * 1024;

/** La risposta è JSONP, `imdb$titolo({...})`: il JSON sta tra la prima e l'ultima graffa. */
const parseJsonp = (body: string): { d?: unknown } =>
  JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)) as { d?: unknown };

const TIMEOUT_MS = 5_000;
const MAX_MATCHES = 10;
const types: Record<string, ContentType> = {
  feature: 'movie',
  'TV movie': 'movie',
  'TV special': 'movie',
  'TV series': 'series',
  'TV mini-series': 'series',
};

const toMatch = (value: unknown): TitleMatch | undefined => {
  const item = (value ?? {}) as Record<string, unknown>;
  const type = types[String(item.q)];
  if (!type || typeof item.l !== 'string' || !/^tt\d{1,10}$/.test(String(item.id))) {
    return undefined;
  }
  return {
    ref: { type, imdb: String(item.id) },
    title: item.l,
    ...(Number.isSafeInteger(item.y) ? { year: Number(item.y) } : {}),
  };
};

/**
 * Suggerimenti pubblici di IMDb, la stessa fonte usata da name-to-imdb. Non serve una chiave, ma
 * i titoli sono spesso in inglese e non dicono quali stagioni sono uscite.
 */
export class ImdbTitles implements TitleCatalog {
  constructor(private readonly fetcher: typeof fetch = globalFetch) {}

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
        { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' }
      );
      if (!response.ok) {
        return undefined;
      }
      const data = parseJsonp(await boundedText(response, MAX_SUGGESTIONS_BYTES));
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
