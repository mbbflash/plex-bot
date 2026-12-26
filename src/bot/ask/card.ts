import type { CallbackQuery, InlineKeyboardButton, Message, User } from 'grammy/types';
import {
  formatTitleRef,
  parseTitleRef,
  type TitleCatalog,
  type TitleRef,
} from '../../domain/title-catalog';
import type { ResolvedDependencies } from '../types';
import { KINDS } from './texts';

export type AskDependencies = ResolvedDependencies & { titles: TitleCatalog };

/** Chi sta parlando con il bot e, dopo un tocco, il messaggio da aggiornare. */
export interface Asker {
  user: User;
  chat: number;
  query?: CallbackQuery;
  /** Messaggio scritto dalla persona, a cui la scheda risponde. */
  source?: { id: number; text: string };
}

/** Titolo riconosciuto: la prima riga di ogni scheda è sempre il titolo. */
export interface KnownTitle {
  ref: TitleRef & { imdb: string };
  title: string;
  year?: number;
}

export type AskVerb =
  | 'yes'
  | 'enough'
  | 'missing'
  | 'cancel'
  | 'view'
  | 'ask'
  | 'season'
  | 'fresh'
  | 'undo'
  | 'more'
  | 'grid'
  | 'follow'
  | 'unfollow'
  | 'problem'
  | 'report'
  | 'other'
  | 'kind'
  | 'detail'
  | 'requests'
  | 'help'
  | 'home';

export interface AskAction {
  verb: AskVerb;
  ref?: TitleRef;
  arg?: string;
}

const codes: Record<AskVerb, string> = {
  yes: 'y',
  enough: 'b',
  missing: 'a',
  cancel: 'c',
  view: 'v',
  ask: 'q',
  season: 's',
  fresh: 'e',
  undo: 'x',
  more: 'm',
  grid: 'g',
  follow: 'f',
  unfollow: 'u',
  problem: 'p',
  report: 'i',
  other: 'n',
  kind: 'k',
  detail: 'd',
  requests: 'r',
  help: 'h',
  home: 'o',
};
const verbs = new Map(Object.entries(codes).map(([verb, code]) => [code, verb as AskVerb]));

/** Forma `a:<verbo>:<m|s>:<id>[:argomento]`, sempre entro i 64 byte ammessi da Telegram. */
export const askButton = (
  text: string,
  verb: AskVerb,
  ref?: TitleRef,
  arg?: string | number
): InlineKeyboardButton.CallbackButton => ({
  text,
  callback_data: [
    'a',
    codes[verb],
    ref ? formatTitleRef(ref) : '-:-',
    ...(arg === undefined ? [] : [arg]),
  ].join(':'),
});

export const kindButtons = (): InlineKeyboardButton[] => [
  askButton(KINDS.movie, 'kind', undefined, 'movie'),
  askButton(KINDS.series, 'kind', undefined, 'series'),
];

export const parseAskAction = (data?: string): AskAction | undefined => {
  const match = data?.match(/^a:(\w):([ms-]):([^:]+)(?::(.+))?$/);
  const verb = match && verbs.get(match[1]);
  if (!match || !verb) {
    return undefined;
  }
  const ref = parseTitleRef(match[2], match[3]);
  return ref || match[2] === '-' ? { verb, ref, arg: match[4] } : undefined;
};

export const messageOf = (query?: CallbackQuery): Message | undefined =>
  query?.message && 'text' in query.message ? (query.message as Message) : undefined;

/** Il testo che la persona aveva cercato: la scheda è sempre una risposta a quel messaggio. */
export const searchedText = (query?: CallbackQuery): string | undefined =>
  messageOf(query)?.reply_to_message?.text;

export const cardTitle = (query?: CallbackQuery): { title: string; year?: number } | undefined => {
  const message = messageOf(query);
  const pressed = message?.reply_markup?.inline_keyboard
    .flat()
    .find((button) => 'callback_data' in button && button.callback_data === query?.data);
  if (!pressed) {
    // Un pulsante che non è su questo messaggio non dice nulla del titolo mostrato.
    return undefined;
  }
  const [title, line] = message?.text?.split('\n') ?? [];
  // Nei messaggi già mandati dopo l'anno c'è un punto e il testo continua sulla stessa riga.
  const year = line?.match(/^(?:Film|Serie TV) del (\d{4})(?:\.|$)/)?.[1];
  return title && line ? { title, ...(year ? { year: Number(year) } : {}) } : undefined;
};

/** Ricava il titolo dalla scheda; interroga il catalogo solo se la scheda non basta. */
export const knownTitle = async (
  deps: AskDependencies,
  ref: TitleRef,
  query?: CallbackQuery
): Promise<KnownTitle | undefined> => {
  const shown = cardTitle(query);
  if (ref.imdb && shown) {
    return { ref: { ...ref, imdb: ref.imdb }, ...shown };
  }
  const details = await deps.titles.details(ref);
  return details && { ref: details.ref, title: details.title, year: details.year };
};

export const kindLine = ({ ref, year }: KnownTitle): string =>
  `${ref.type === 'movie' ? 'Film' : 'Serie TV'}${year ? ` del ${year}` : ''}`;
