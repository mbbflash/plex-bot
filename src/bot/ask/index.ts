import type { CallbackQuery, Message } from 'grammy/types';
import { startSelection } from '../start-menu';
import type { ResolvedDependencies } from '../types';
import { UserLimitError } from '../../domain/user-limits';
import {
  askButton,
  knownTitle,
  parseAskAction,
  type AskAction,
  type AskDependencies,
  type Asker,
  type KnownTitle,
} from './card';
import { confirmFilm } from './film';
import { followSeries, unfollowSeries } from './follow';
import { showHelp } from './help';
import { confirmCancel, showCancellable, showMyRequests, undoRequest } from './my-requests';
import { addProblemNote, reportProblem, showProblems } from './problems';
import { change, claim, homeRow, say } from './screen';
import { askTitle, proposal, showHome } from './screens';
import { searchKind, searchMessage, showNext } from './search';
import { askNewEpisodes, askSeason, showMore, showSeasons } from './seasons';
import { askMissing, askWholeSeries, confirmSeries, enough } from './series';
import * as text from './texts';
import * as template from '../templates';

const numberOf = (arg?: string): number | undefined =>
  arg !== undefined && /^\d{1,4}$/.test(arg) ? Number(arg) : undefined;

const onTitle = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  { verb, arg }: AskAction
): Promise<void> => {
  const film = known.ref.type === 'movie';
  const number = numberOf(arg);
  if (verb === 'yes' || (verb === 'ask' && film)) {
    await (film ? confirmFilm : confirmSeries)(deps, asker, known);
  } else if (verb === 'ask') {
    await askWholeSeries(deps, asker, known);
  } else if (verb === 'view') {
    await change(deps, asker, proposal(known, known.ref.type));
  } else if (verb === 'enough') {
    await enough(deps, asker, known);
  } else if (verb === 'missing') {
    await askMissing(deps, asker, known);
  } else if (verb === 'season' && number) {
    await askSeason(deps, asker, known, number);
  } else if (verb === 'fresh' && number) {
    await askNewEpisodes(deps, asker, known, number);
  } else if (verb === 'more') {
    await showMore(deps, asker, known);
  } else if (verb === 'grid') {
    await showSeasons(deps, asker, known, number);
  } else if (verb === 'follow') {
    await followSeries(deps, asker, known);
  } else if (verb === 'problem') {
    // La "n" è degli avvisi già mandati, che indicavano così la stagione arrivata.
    await showProblems(deps, asker, known, numberOf(arg?.replace(/^n/, '')) || undefined);
  } else if (verb === 'report') {
    await reportProblem(deps, asker, known, arg ?? 'other');
  }
};

/** Ciò che non ha bisogno di sapere il titolo, o lo legge dalle richieste salvate. */
const onScreen = async (
  deps: AskDependencies,
  asker: Asker,
  { verb, ref, arg }: AskAction
): Promise<boolean> => {
  if (verb === 'kind') {
    await searchKind(deps, asker, arg);
  } else if (verb === 'home') {
    await showHome(deps, asker);
  } else if (verb === 'help') {
    await showHelp(deps, asker, arg);
  } else if (verb === 'requests') {
    await showMyRequests(deps, asker);
  } else if (verb === 'cancel') {
    await showCancellable(deps, asker, arg);
  } else if (verb === 'other') {
    await (ref ? showNext(deps, asker, ref, arg) : askTitle(deps, asker, 'any'));
  } else if (ref?.imdb && verb === 'detail') {
    await confirmCancel(deps, asker, ref, numberOf(arg));
  } else if (ref?.imdb && verb === 'undo') {
    await undoRequest(deps, asker, ref.imdb, numberOf(arg));
  } else if (ref?.imdb && verb === 'unfollow') {
    await unfollowSeries(deps, asker, ref.imdb);
  } else {
    return false;
  }
  return true;
};

/** Anche chi ha già chiesto troppo deve trovare un'uscita sotto la spiegazione. */
const withinLimits = async (
  deps: AskDependencies,
  asker: Asker,
  run: () => Promise<void>
): Promise<void> => {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof UserLimitError)) {
      throw error;
    }
    await say(deps, asker, {
      pieces: [error.message],
      keyboard: [[askButton(text.MY_REQUESTS, 'requests')], homeRow()],
    });
  }
};

/** Falso per un pulsante che questa versione non conosce. */
export const handleAskCallback = async (
  query: CallbackQuery,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (!query.message) {
    return false;
  }
  const asker: Asker = { user: query.from, chat: query.message.chat.id, query };
  const selected = startSelection(query.data);
  const action = parseAskAction(query.data);
  if (query.data !== 'start:new' && !selected && !action) {
    return false;
  }
  if (!(await claim(deps, asker))) {
    return true;
  }
  if (selected) {
    await askTitle(deps, asker, selected);
  } else if (!action) {
    await showHome(deps, asker);
  } else if (!(await onScreen(deps, asker, action)) && action.ref) {
    const known = await knownTitle(deps, action.ref, query);
    await (known
      ? withinLimits(deps, asker, () => onTitle(deps, asker, known, action))
      : say(deps, asker, { pieces: [text.incomplete], keyboard: [homeRow()] }));
  }
  return true;
};

/** I pulsanti lasciati nelle chat dalle versioni precedenti portano a un nuovo inizio. */
export const handleOldButton = async (
  query: CallbackQuery,
  deps: ResolvedDependencies
): Promise<void> => {
  const asker: Asker = { user: query.from, chat: query.message!.chat.id, query };
  if (await claim(deps, asker)) {
    await showHome(deps, asker, template.oldButton);
  }
};

const command = (message: Message): string | undefined =>
  message.text?.match(/^\/(\w+)(?:@\w+)?(?:\s|$)/)?.[1].toLowerCase();

/** I bottoni fissi non ci sono più: chi li ha ancora li vede sparire al primo uso. */
const dropFixedButtons = (deps: AskDependencies, chat: number) =>
  deps.api.sendMessage(chat, 'Va bene.', { reply_markup: { remove_keyboard: true } });

/** Comandi e parole che valgono come un comando; gli altri proseguono verso quelli esistenti. */
export const handleAskCommand = async (
  message: Message,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (message.chat.type !== 'private' || !message.from) {
    return false;
  }
  const asker: Asker = { user: message.from, chat: message.chat.id };
  const typed = message.text;
  const name = command(message);
  const kind = (['movie', 'series'] as const).find((type) => typed === text.KINDS[type]);
  if (kind || typed === text.MY_REQUESTS || typed === text.HELP) {
    await dropFixedButtons(deps, asker.chat);
  }
  if (name === 'start') {
    await showHome(deps, asker, text.hello);
  } else if (name === 'richieste' || typed === text.MY_REQUESTS) {
    await showMyRequests(deps, asker);
  } else if (kind) {
    await askTitle(deps, asker, kind);
  } else if (text.wantsHome(typed)) {
    await showHome(deps, asker);
  } else if (name === 'help' || name === 'aiuto' || text.wantsHelp(typed)) {
    await showHelp(deps, asker);
  } else {
    return false;
  }
  return true;
};

/** Chi scrive "sì" sotto una domanda vuol dire il pulsante, non un film che si chiama così. */
const typedAnswer = (deps: AskDependencies, message: Message): CallbackQuery | undefined => {
  const open = deps.openCards?.get(message.chat.id);
  const answer = message.reply_to_message ? undefined : text.typedAnswer(message.text);
  if (!open?.question || !answer) {
    return undefined;
  }
  const data = open.question[answer];
  return {
    // Legato al messaggio: se Telegram lo consegna di nuovo la richiesta resta una sola.
    id: `scritto-${message.chat.id}-${message.message_id}`,
    from: message.from!,
    chat_instance: '',
    data,
    message: {
      message_id: open.message,
      date: message.date,
      chat: message.chat,
      text: open.question.text,
      reply_markup: { inline_keyboard: [[{ text: text.HOME, callback_data: data }]] },
      ...(open.source
        ? { reply_to_message: { message_id: open.source.id, text: open.source.text } }
        : {}),
    },
  } as CallbackQuery;
};

/** Un saluto, un "grazie" o un "sì" quando non c'è nulla da confermare: non sono titoli. */
const answerCourtesy = async (
  deps: AskDependencies,
  asker: Asker,
  message: Message
): Promise<boolean> => {
  const open = deps.openCards?.get(asker.chat);
  const typed = message.text;
  if (message.reply_to_message) {
    return false;
  }
  if (text.isGreeting(typed)) {
    await showHome(deps, asker, text.hello);
  } else if (!text.isCourtesy(typed) && (!text.typedAnswer(typed) || open?.prompt)) {
    return false;
  } else if (open?.question) {
    // Chi ringrazia davanti a "È questo?" crede di aver finito, ma la richiesta non è partita.
    await deps.api.sendMessage(asker.chat, text.stillOpen, {
      reply_parameters: { message_id: open.message, allow_sending_without_reply: true },
    });
  } else {
    await say(deps, asker, { pieces: [text.welcome], keyboard: [homeRow()] });
  }
  return true;
};

/** Ogni testo libero in privato è un titolo, tranne le risposte a una domanda e i saluti. */
export const handleAskMessage = async (
  message: Message,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (message.chat.type !== 'private' || !message.from) {
    return false;
  }
  const asker: Asker = { user: message.from, chat: message.chat.id };
  const typed = message.text?.trim();
  if (!typed) {
    if (message.photo ?? message.voice ?? message.audio ?? message.sticker ?? message.video) {
      await say(deps, asker, { pieces: [text.onlyText], keyboard: [homeRow()] });
    }
    return true;
  }
  if (await addProblemNote(deps, message)) {
    return true;
  }
  const answer = typedAnswer(deps, message);
  if (answer) {
    return handleAskCallback(answer, deps);
  }
  if (await answerCourtesy(deps, asker, message)) {
    return true;
  }
  await searchMessage(deps, { ...asker, source: { id: message.message_id, text: typed } }, message);
  return true;
};
