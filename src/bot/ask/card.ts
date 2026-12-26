import type { CallbackQuery, InlineKeyboardButton, Message, User } from 'grammy/types';
import type { ContentType } from '../../domain/content-type';
import { formatItalianImdbUrl } from '../../domain/imdb-identity';
import {
  formatTitleRef,
  parseTitleRef,
  type TitleCatalog,
  type TitleDetails,
  type TitleRef,
} from '../../domain/title-catalog';
import { isMessageNotModified } from '../telegram-messages';
import type { ResolvedDependencies } from '../types';

export type AskDependencies = ResolvedDependencies & { titles: TitleCatalog };

/** Chi sta parlando con il bot e, dopo un tocco, il messaggio da aggiornare. */
export interface Asker {
  user: User;
  chat: number;
  query?: CallbackQuery;
  /** Messaggio scritto dalla persona, a cui la scheda risponde. */
  source?: number;
}

export interface Card {
  title?: string;
  body: string;
  keyboard?: InlineKeyboardButton[][];
  /** ID IMDb del titolo: ne mostra l'anteprima e rende toccabile la prima riga. */
  imdb?: string;
}

/** Titolo riconosciuto: la prima riga di ogni scheda è sempre il titolo. */
export interface KnownTitle {
  ref: TitleRef & { imdb: string };
  title: string;
  year?: number;
}

export type AskVerb =
  | 'view'
  | 'ask'
  | 'season'
  | 'undo'
  | 'more'
  | 'grid'
  | 'follow'
  | 'unfollow'
  | 'problem'
  | 'report'
  | 'other'
  | 'detail'
  | 'requests'
  | 'help';

export interface AskAction {
  verb: AskVerb;
  ref?: TitleRef;
  arg?: string;
}

const codes: Record<AskVerb, string> = {
  view: 'v',
  ask: 'q',
  season: 's',
  undo: 'x',
  more: 'm',
  grid: 'g',
  follow: 'f',
  unfollow: 'u',
  problem: 'p',
  report: 'i',
  other: 'n',
  detail: 'd',
  requests: 'r',
  help: 'h',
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

export const parseAskAction = (data?: string): AskAction | undefined => {
  const match = data?.match(/^a:(\w):([ms-]):([^:]+)(?::(.+))?$/);
  const verb = match && verbs.get(match[1]);
  if (!match || !verb) {
    return undefined;
  }
  const ref = parseTitleRef(match[2], match[3]);
  return ref || match[2] === '-' ? { verb, ref, arg: match[4] } : undefined;
};

const messageOf = (query?: CallbackQuery): Message | undefined =>
  query?.message && 'text' in query.message ? (query.message as Message) : undefined;

/** Il testo che la persona aveva cercato: la scheda è sempre una risposta a quel messaggio. */
export const searchedText = (query?: CallbackQuery): string | undefined =>
  messageOf(query)?.reply_to_message?.text;

export const cardTitle = (query?: CallbackQuery): { title: string; year?: number } | undefined => {
  const message = messageOf(query);
  const pressed = message?.reply_markup?.inline_keyboard
    .flat()
    .find((button) => 'callback_data' in button && button.callback_data === query?.data);
  // Nell'elenco dei risultati il titolo sta sul pulsante, nelle altre schede sulla prima riga.
  if (!pressed) {
    // Un pulsante che non è su questo messaggio non dice nulla del titolo mostrato.
    return undefined;
  }
  const choice = pressed.text.match(/^(.+?)(?: \((\d{4})\))?(?:, serie TV)?$/);
  if (parseAskAction(query?.data)?.verb === 'view' && choice && pressed.text !== 'Indietro') {
    return { title: choice[1], ...(choice[2] ? { year: Number(choice[2]) } : {}) };
  }
  const [title, line] = message?.text?.split('\n') ?? [];
  const year = line?.match(/ del (\d{4})\./)?.[1];
  return title && line ? { title, ...(year ? { year: Number(year) } : {}) } : undefined;
};

/**
 * Un risultato di TMDB non porta l'ID IMDb: se nel frattempo TMDB è stato spento o non risponde,
 * lo stesso titolo si ritrova per tipo e anno. La scheda che segue mostra ciò che è stato trovato.
 */
const sameElsewhere = async (
  deps: AskDependencies,
  ref: TitleRef,
  shown: { title: string; year?: number }
): Promise<TitleDetails | undefined> => {
  const match = (await deps.titles.search(shown.title))?.find(
    (item) => item.ref.imdb && item.ref.type === ref.type && item.year === shown.year
  );
  return match && { ...match, ref: { ...match.ref, imdb: match.ref.imdb! } };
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
  const details =
    (await deps.titles.details(ref)) ??
    (shown && !ref.imdb && (await sameElsewhere(deps, ref, shown)));
  if (!details) {
    return undefined;
  }
  return { ref: details.ref, title: details.title, year: details.year };
};

/**
 * L'anteprima la prepara Telegram dalla pagina italiana di IMDb, senza chiamate del bot. Se manca,
 * il messaggio parte lo stesso e il link resta sul titolo.
 */
const titleLink = ({ title, imdb }: Card) => {
  const url = title && imdb ? formatItalianImdbUrl(imdb) : undefined;
  const range = { offset: 0, length: title?.length ?? 0 };
  return {
    link_preview_options: url
      ? { url, prefer_large_media: true, show_above_text: true }
      : { is_disabled: true },
    ...(title
      ? {
          entities: [
            { type: 'bold' as const, ...range },
            ...(url ? [{ type: 'text_link' as const, ...range, url }] : []),
          ],
        }
      : {}),
  };
};

/** Mostra una scheda: dopo un tocco aggiorna quella sotto le dita invece di aggiungerne altre. */
export const showCard = async (
  deps: Pick<AskDependencies, 'api'>,
  asker: Asker,
  card: Card
): Promise<void> => {
  const text = card.title ? `${card.title}\n${card.body}` : card.body;
  const options = {
    reply_markup: { inline_keyboard: card.keyboard ?? [] },
    ...titleLink(card),
  };
  const message = asker.query?.message;
  if (message) {
    try {
      await deps.api.editMessageText(asker.chat, message.message_id, text, options);
      return;
    } catch (error) {
      if (isMessageNotModified(error)) {
        return;
      }
    }
  }
  await deps.api.sendMessage(asker.chat, text, {
    ...options,
    ...(asker.source === undefined
      ? {}
      : { reply_parameters: { message_id: asker.source, allow_sending_without_reply: true } }),
  });
};

export const kindLine = (type: ContentType, year?: number): string =>
  `${type === 'movie' ? 'Film' : 'Serie TV'}${year ? ` del ${year}` : ''}.`;
