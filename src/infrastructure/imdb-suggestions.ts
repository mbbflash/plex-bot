import { remove as removeDiacritics } from 'diacritics';
import type { ContentType } from '../domain/content-type';
import { boundedText } from './bounded-body';

/** Voce dei suggerimenti pubblici di IMDb, con i nomi leggibili usati dal resto del bot. */
export interface ImdbMeta {
  id?: unknown;
  name?: unknown;
  year?: unknown;
  type?: unknown;
}

export type ImdbSearch = (
  name: string,
  type: ContentType,
  signal: AbortSignal
) => Promise<ImdbMeta | undefined>;

const accepted: Record<ContentType, Set<unknown>> = {
  movie: new Set(['feature', 'TV special']),
  series: new Set(['TV series', 'TV mini-series']),
};
const SIMILARITY = 0.6;

const comparable = (name: string): string =>
  name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .toLowerCase()
    .replace('the ', '')
    .replace(/\s+/g, ' ')
    .trim();

/** Forma minima del titolo: senza parentesi finali, simboli e spazi ripetuti. */
const simplified = (name: string): string =>
  comparable(
    name
      .toLowerCase()
      .trim()
      .replace(/\([^(]+\)$/, '')
      .replace(/&/g, 'and')
      .replace(/[^0-9a-z ]+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .join(' ')
  );

const editDistance = (left: string, right: string): number => {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      const replaced = previous[column - 1] + Number(left[row - 1] !== right[column - 1]);
      current.push(Math.min(replaced, previous[column] + 1, current[column - 1] + 1));
    }
    previous = current;
  }
  return previous[right.length];
};

const similarity = (left: string, right: string): number => {
  const longest = Math.max(left.length, right.length);
  return longest ? (longest - editDistance(left, right)) / longest : 1;
};

const overlaps = (left: string, right: string): boolean =>
  left.startsWith(right) || left.endsWith(right) || right.startsWith(left) || right.endsWith(left);

/**
 * Il titolo più simile; se non contiene quello cercato, vince uno che lo contiene; altrimenti il
 * primo, perché il testo può essere un titolo alternativo.
 */
export const bestSuggestion = (
  results: unknown[],
  name: string,
  type: ContentType
): ImdbMeta | undefined => {
  const wanted = comparable(name);
  const wantedSimple = simplified(name);
  let first: ImdbMeta | undefined;
  let containing: ImdbMeta | undefined;
  let closest: { meta: ImdbMeta; score: number; contains: boolean } | undefined;
  for (const raw of results) {
    const item = (raw ?? {}) as { id?: unknown; l?: unknown; y?: unknown; q?: unknown };
    if (!/^tt\d{7,8}$/.test(String(item.id ?? '')) || !accepted[type].has(item.q)) {
      continue;
    }
    const meta = { id: item.id, name: item.l, year: item.y, type: item.q };
    const title = typeof item.l === 'string' ? item.l : '';
    const score = title ? similarity(wanted, comparable(title)) : 0;
    const contains = title !== '' && overlaps(wantedSimple, simplified(title));
    if (score > SIMILARITY && score > (closest?.score ?? 0)) {
      closest = { meta, score, contains };
    }
    containing ??= contains ? meta : undefined;
    first ??= meta;
  }
  return closest && (closest.contains || !containing) ? closest.meta : (containing ?? first);
};

export const MAX_SUGGESTIONS_BYTES = 1024 * 1024;

/** La risposta è JSONP, `imdb$titolo({...})`: il JSON sta tra la prima e l'ultima graffa. */
export const parseJsonp = (body: string): { d?: unknown } =>
  JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)) as { d?: unknown };

/** Una sola richiesta HTTP con `fetch`, disponibile sia su Node sia su Cloudflare. */
export const searchImdbSuggestions: ImdbSearch = async (name, type, signal) => {
  // Gli alfabeti non latini e le emoji non sono ammessi nei suggerimenti.
  const term = removeDiacritics(name.replace(/[\u0370-\uFFFF][ \t]*/g, ''));
  if (!term) {
    return undefined;
  }
  const response = await fetch(
    `https://sg.media-imdb.com/suggests/${encodeURIComponent(term.charAt(0).toLowerCase())}/${encodeURIComponent(term)}.json`,
    { signal }
  );
  if (response.status !== 200) {
    return undefined;
  }
  const { d: results } = parseJsonp(await boundedText(response, MAX_SUGGESTIONS_BYTES));
  return Array.isArray(results) ? bestSuggestion(results, term, type) : undefined;
};
