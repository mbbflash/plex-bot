import type { InlineKeyboardButton, Message } from 'grammy/types';
import { formatItalianImdbUrl } from '../../domain/imdb-identity';
import type { OpenCard } from '../../domain/open-card';
import { clearInlineKeyboard, isMessageNotModified } from '../telegram-messages';
import type { HandlerDependencies } from '../types';
import { askButton, messageOf, type Asker } from './card';
import { rich, type Piece } from './rich';
import { HOME } from './texts';

type ScreenDependencies = Pick<HandlerDependencies, 'api' | 'openCards'>;

/** La chat in cui si parla e il tocco o il testo da cui si arriva. */
type Viewer = Omit<Asker, 'user'>;

/** Una schermata; ne resta attiva una sola per chat, l'ultima. */
export interface Screen {
  pieces: Piece[];
  keyboard?: InlineKeyboardButton[][];
  /** ID IMDb di cui mostrare l'anteprima, grande sopra una proposta e piccola sotto una chiusura. */
  imdb?: string;
  small?: true;
  /** I pulsanti rileggono il titolo scritto dalla persona: il messaggio deve rispondere a quello. */
  rereads?: true;
  /** I primi due pulsanti sono un sì e un no: si può rispondere anche scrivendolo. */
  yesNo?: true;
}

export const homeRow = (): InlineKeyboardButton[] => [askButton(HOME, 'home')];

/**
 * L'anteprima la prepara Telegram dalla pagina italiana di IMDb, senza chiamate del bot. Se manca,
 * il messaggio parte lo stesso.
 */
const preview = ({ imdb, small }: Screen) => ({
  link_preview_options: imdb
    ? {
        url: formatItalianImdbUrl(imdb),
        ...(small
          ? { prefer_small_media: true }
          : { prefer_large_media: true, show_above_text: true }),
      }
    : { is_disabled: true },
});

const callbacksOf = (keyboard: InlineKeyboardButton[][] = []): string[] =>
  keyboard.flat().flatMap((button) => ('callback_data' in button ? [button.callback_data] : []));

const sourceOf = ({ query, source }: Viewer): OpenCard['source'] => {
  const replied = messageOf(query)?.reply_to_message;
  return source ?? (replied?.text ? { id: replied.message_id, text: replied.text } : undefined);
};

/** Ricorda la schermata nuova e toglie i pulsanti a quella che c'era prima. */
const remember = async (
  { api, openCards }: ScreenDependencies,
  chat: number,
  card: OpenCard,
  pressed?: number
): Promise<void> => {
  const prior = openCards?.get(chat);
  openCards?.set(chat, card);
  if (prior?.buttons && prior.message !== card.message && prior.message !== pressed) {
    await clearInlineKeyboard(api, chat, prior.message);
  }
};

const opened = (asker: Viewer, message: number, screen: Screen, text: string): OpenCard => {
  const [yes, no] = callbacksOf(screen.keyboard);
  return {
    message,
    at: Date.now(),
    buttons: !!screen.keyboard?.length,
    source: sourceOf(asker),
    ...(screen.yesNo ? { question: { text, yes, no } } : {}),
  };
};

/** Cambia il messaggio toccato: serve quando si resta sullo stesso passo, come al titolo dopo. */
export const change = async (
  deps: ScreenDependencies,
  asker: Viewer,
  screen: Screen
): Promise<void> => {
  const id = asker.query?.message?.message_id;
  if (id === undefined) {
    await say(deps, asker, screen);
    return;
  }
  const { text, entities } = rich(screen.pieces);
  try {
    await deps.api.editMessageText(asker.chat, id, text, {
      entities,
      reply_markup: { inline_keyboard: screen.keyboard ?? [] },
      ...preview(screen),
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      await say(deps, asker, screen);
      return;
    }
  }
  await remember(deps, asker.chat, opened(asker, id, screen, text));
};

/** La scheda toccata resta nella chat con la risposta data e senza pulsanti. */
const settle = async (
  { api }: ScreenDependencies,
  asker: Viewer,
  message: Message | undefined
): Promise<void> => {
  const { chat, query } = asker;
  const pressed = message?.reply_markup?.inline_keyboard
    .flat()
    .find((button) => 'callback_data' in button && button.callback_data === query?.data);
  if (!message?.text || !pressed || pressed.text === HOME) {
    await clearInlineKeyboard(api, chat, query!.message!.message_id);
    return;
  }
  try {
    await api.editMessageText(chat, message.message_id, `${message.text}\n\n👉 ${pressed.text}`, {
      entities: message.entities,
      link_preview_options: message.link_preview_options ?? { is_disabled: true },
    });
  } catch {
    // La risposta è già arrivata sotto: resta soltanto un pulsante che non fa danni.
  }
};

/** Manda un messaggio nuovo in fondo alla chat e chiude la schermata da cui si arriva. */
const deliver = async (
  deps: ScreenDependencies,
  asker: Viewer,
  text: string,
  options: { extra: object; card: (id: number) => OpenCard }
): Promise<void> => {
  const sent = await deps.api.sendMessage(asker.chat, text, options.extra);
  const pressed = asker.query?.message;
  await remember(deps, asker.chat, options.card(sent.message_id), pressed?.message_id);
  if (pressed) {
    await settle(deps, asker, messageOf(asker.query));
  }
};

export const say = async (
  deps: ScreenDependencies,
  asker: Viewer,
  screen: Screen
): Promise<void> => {
  const { text, entities } = rich(screen.pieces);
  const source = screen.rereads ? sourceOf(asker) : undefined;
  await deliver(deps, asker, text, {
    extra: {
      entities,
      ...preview(screen),
      ...(screen.keyboard ? { reply_markup: { inline_keyboard: screen.keyboard } } : {}),
      ...(source
        ? { reply_parameters: { message_id: source.id, allow_sending_without_reply: true } }
        : {}),
    },
    card: (id) => opened(asker, id, screen, text),
  });
};

/** Domanda a cui si risponde scrivendo: apre la tastiera e non ha pulsanti. */
export const prompt = (
  deps: ScreenDependencies,
  asker: Viewer,
  text: string,
  placeholder: string
): Promise<void> =>
  deliver(deps, asker, text, {
    extra: {
      link_preview_options: { is_disabled: true },
      reply_markup: { force_reply: true, input_field_placeholder: placeholder },
    },
    card: (id) => ({ message: id, at: Date.now(), buttons: false, prompt: text }),
  });

/** Dopo un po' chi scrive senza citare la domanda sta parlando d'altro. */
const ANSWER_MS = 15 * 60_000;

/** La domanda a cui risponde un messaggio: quella citata oppure, se è recente, l'ultima del bot. */
export const answeredQuestion = (
  { openCards }: ScreenDependencies,
  { chat, reply_to_message: quoted }: Message
): string | undefined => {
  if (quoted) {
    return quoted.from?.is_bot ? quoted.text : undefined;
  }
  const open = openCards?.get(chat.id);
  return open && Date.now() - open.at < ANSWER_MS ? open.prompt : undefined;
};

/**
 * Falso se il pulsante è già stato usato, come nel secondo di due tocchi veloci. Quello di un
 * messaggio più vecchio vale ancora: il messaggio torna a essere la schermata aperta, così un update
 * che Telegram consegna di nuovo dopo un errore riprende da capo.
 */
export const claim = async (
  { api, openCards }: ScreenDependencies,
  { chat, query }: Viewer
): Promise<boolean> => {
  const message = query?.message?.message_id;
  if (!openCards || message === undefined) {
    return true;
  }
  const open = openCards.get(chat);
  if (open?.message === message) {
    return true;
  }
  try {
    await api.editMessageReplyMarkup(chat, message, { reply_markup: { inline_keyboard: [] } });
  } catch (error) {
    if (isMessageNotModified(error)) {
      return false;
    }
  }
  await remember({ api, openCards }, chat, { message, at: Date.now(), buttons: true });
  return true;
};
