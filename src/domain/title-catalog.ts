import type { ContentType } from './content-type';

/** Riferimento compatto a un titolo: sta nei 64 byte di un pulsante insieme all'azione. */
export interface TitleRef {
  type: ContentType;
  imdb?: string;
  tmdb?: number;
}

/** Risultato di una ricerca, sufficiente per scegliere ma non sempre per chiedere. */
export interface TitleMatch {
  ref: TitleRef;
  title: string;
  year?: number;
}

export interface ReleasedSeason {
  season: number;
  /** Episodi già usciti, numerati da 1. */
  episodes: number;
}

export interface TitleDetails extends TitleMatch {
  ref: TitleRef & { imdb: string };
  /** Stagioni regolari già uscite; assente quando il catalogo non le conosce. */
  seasons?: ReleasedSeason[];
}

export interface TitleCatalog {
  /** `undefined` indica un catalogo irraggiungibile, non un titolo inesistente. */
  search(text: string, type?: ContentType): Promise<TitleMatch[] | undefined>;
  details(ref: TitleRef): Promise<TitleDetails | undefined>;
}

export const formatTitleRef = (ref: TitleRef): string =>
  `${ref.type === 'movie' ? 'm' : 's'}:${ref.imdb ?? ''}${ref.tmdb ? `.${ref.tmdb}` : ''}`;

export const parseTitleRef = (kind: string, ids: string): TitleRef | undefined => {
  const match = ids.match(/^(tt\d+)?(?:\.(\d+))?$/);
  if (!match || !ids || (kind !== 'm' && kind !== 's')) {
    return undefined;
  }
  return {
    type: kind === 'm' ? 'movie' : 'series',
    ...(match[1] ? { imdb: match[1] } : {}),
    ...(match[2] ? { tmdb: Number(match[2]) } : {}),
  };
};

export const sameTitle = (left: TitleRef, right: TitleRef): boolean =>
  left.type === right.type &&
  ((!!left.imdb && left.imdb === right.imdb) || (!!left.tmdb && left.tmdb === right.tmdb));

const comparable = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the /, '');

/** Anno scritto in coda al titolo, come in "Dune 1984" o "Dune (1984)". */
export const splitYear = (text: string): { name: string; year: number } | undefined => {
  const typed = text.trim();
  const match = typed.match(/[\s,]\(?((?:19|20)\d{2})\)?$/);
  // Un ciclo e non un'espressione regolare: con molti spazi quella impiegherebbe secondi.
  let end = match?.index ?? 0;
  while (end > 0 && /[\s,]/.test(typed[end - 1])) {
    end -= 1;
  }
  return match && end ? { name: typed.slice(0, end), year: Number(match[1]) } : undefined;
};

/**
 * Prima i titoli uguali al testo, poi gli altri come li ordina il catalogo. Una somiglianza parziale
 * non conta: IMDb riconosce i titoli italiani ma li restituisce in inglese, e "Il padrino" somiglia
 * più a "3 Supermen contro il Padrino" che a "The Godfather".
 */
const exactFirst = (text: string, matches: TitleMatch[]): TitleMatch[] => {
  const split = splitYear(text);
  const whole = comparable(text);
  const name = split && comparable(split.name);
  const isExact = ({ title, year }: TitleMatch): boolean => {
    const found = comparable(title);
    return found === whole || (found === name && year === split?.year);
  };
  return [...matches.filter(isExact), ...matches.filter((match) => !isExact(match))];
};

/**
 * I titoli da proporre uno alla volta, dal più probabile. Cerca il testo com'è; solo se non trova
 * nulla prova a leggere l'anno in coda.
 */
export const searchTitles = async (
  catalog: TitleCatalog,
  text: string,
  type?: ContentType
): Promise<TitleMatch[] | undefined> => {
  const matches = await catalog.search(text, type);
  const split = matches?.length === 0 ? splitYear(text) : undefined;
  if (!split) {
    return matches && exactFirst(text, matches);
  }
  const wider = await catalog.search(split.name, type);
  const sameYear = wider?.filter((match) => match.year === split.year);
  return sameYear?.length
    ? exactFirst(split.name, sameYear)
    : wider && exactFirst(split.name, wider);
};
