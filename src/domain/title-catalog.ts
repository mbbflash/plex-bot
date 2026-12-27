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
  /** Vero se ne usciranno altri episodi; assente quando il catalogo non lo dice. */
  ongoing?: boolean;
}

export interface TitleCatalog {
  /** `undefined` indica un catalogo irraggiungibile, non un titolo inesistente. */
  search(text: string): Promise<TitleMatch[] | undefined>;
  details(ref: TitleRef): Promise<TitleDetails | undefined>;
}

export const formatTitleRef = (ref: TitleRef): string =>
  `${ref.type === 'movie' ? 'm' : 's'}:${ref.imdb ?? ''}${ref.tmdb ? `.${ref.tmdb}` : ''}`;

export const parseTitleRef = (kind: string, ids: string): TitleRef | undefined => {
  const match = ids.match(/^(tt\d{1,10})?(?:\.(\d+))?$/);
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

/** Un modo di chiedere prima del titolo, come "vorrei vedere il film" o "avete la serie". */
const OPENING =
  /^(?:(?:ciao|buongiorno|buonasera|salve|vorrei|voglio|volevo|cerco|cercavo|puoi|potresti|metti|mettere|mettermi|aggiungi|aggiungere|avete|hai|vedere|guardare|chiedere|il|lo|la|un|una|film|serie|tv|anime)[\s,!]+)+/i;
const CLOSING = /[\s,.?!]{1,20}(?:per favore|per piacere|grazie|grazie mille)$/i;

/** Il titolo senza le parole di cortesia; da usare solo se il testo intero non ha trovato nulla. */
export const bareTitle = (text: string): string =>
  text
    .trim()
    .replace(/[?!.\s]{1,100}$/, '')
    .replace(CLOSING, '')
    .replace(OPENING, '');

/**
 * Prima i titoli uguali al testo, poi gli altri come li ordina il catalogo. Una somiglianza parziale
 * non conta: IMDb riconosce i titoli italiani ma li restituisce in inglese, e "Il padrino" somiglia
 * più a "3 Supermen contro il Padrino" che a "The Godfather".
 */
const exactFirst = (text: string) => {
  const split = splitYear(text);
  const whole = comparable(text);
  const name = split && comparable(split.name);
  const isExact = ({ title, year }: TitleMatch): boolean => {
    const found = comparable(title);
    return found === whole || (found === name && year === split?.year);
  };
  return {
    isExact,
    order: (matches: TitleMatch[]) => [
      ...matches.filter(isExact),
      ...matches.filter((match) => !isExact(match)),
    ],
  };
};

/**
 * Il tipo scelto è una preferenza e non un filtro: chi preme Film cercando una serie la trova
 * comunque, al primo tentativo se solo lei ha quel titolo e altrimenti al secondo.
 */
const ordered = (text: string, matches: TitleMatch[], preferred?: ContentType): TitleMatch[] => {
  const { isExact, order } = exactFirst(text);
  if (!preferred) {
    return order(matches);
  }
  const [first, ...rest] = order(matches.filter(({ ref }) => ref.type === preferred));
  const [other, ...others] = order(matches.filter(({ ref }) => ref.type !== preferred));
  const pair =
    other && isExact(other) && first && !isExact(first) ? [other, first] : [first, other];
  return [...pair.filter((match) => match !== undefined), ...rest, ...others];
};

/** Con l'anno in coda valgono i titoli di quell'anno; se non ce ne sono, tutti. */
const withYear = async (
  catalog: TitleCatalog,
  text: string,
  preferred?: ContentType
): Promise<TitleMatch[] | undefined> => {
  const split = splitYear(text);
  if (!split) {
    return [];
  }
  const wider = await catalog.search(split.name);
  const sameYear = wider?.filter((match) => match.year === split.year);
  return wider && ordered(split.name, sameYear?.length ? sameYear : wider, preferred);
};

/** Cerca il testo com'è e, solo se non trova nulla, legge l'anno in coda. */
const asWritten = async (
  catalog: TitleCatalog,
  text: string,
  preferred?: ContentType
): Promise<TitleMatch[] | undefined> => {
  const matches = await catalog.search(text);
  return !matches || matches.length
    ? matches && ordered(text, matches, preferred)
    : withYear(catalog, text, preferred);
};

/**
 * I titoli da proporre uno alla volta, dal più probabile. Se il testo com'è non trova nulla, riprova
 * una volta sola senza le parole che non sono del titolo.
 */
export const searchTitles = async (
  catalog: TitleCatalog,
  text: string,
  preferred?: ContentType
): Promise<TitleMatch[] | undefined> => {
  const matches = await asWritten(catalog, text, preferred);
  const bare = bareTitle(text);
  return matches?.length === 0 && bare && bare !== text
    ? asWritten(catalog, bare, preferred)
    : matches;
};
