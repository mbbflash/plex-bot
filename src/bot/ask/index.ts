import type { CallbackQuery, Message } from 'grammy/types';
import { extractImdbId } from '../../domain/imdb-identity';
import { obviousMatch, sameTitle, searchTitles, type TitleMatch } from '../../domain/title-catalog';
import type { ResolvedDependencies } from '../types';
import {
  askButton,
  cardTitle,
  knownTitle,
  parseAskAction,
  searchedText,
  showCard,
  type AskAction,
  type AskDependencies,
  type Asker,
  type KnownTitle,
} from './card';
import { askFilm, showFilm } from './film';
import { followSeries, stopFollowing, unfollowSeries } from './follow';
import { sendWelcome, showHelp } from './help';
import { showMyRequest, showMyRequests } from './my-requests';
import { addProblemNote, reportProblem, showProblems } from './problems';
import { cancelRequest } from './requests';
import { askSeason, askWholeSeries, showMore, showSeasons, showSeries } from './series';
import * as text from './texts';

const MAX_TITLE = 100;

const enabled = (deps: ResolvedDependencies): deps is AskDependencies =>
  !!deps.simpleFlow && !!deps.titles;

const showTitle = (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  poster?: string
): Promise<void> =>
  known.ref.type === 'movie'
    ? showFilm(deps, asker, known, poster)
    : showSeries(deps, asker, known, poster);

const showMatch = async (deps: AskDependencies, asker: Asker, match: TitleMatch): Promise<void> => {
  const { imdb } = match.ref;
  const known = imdb
    ? { ref: { ...match.ref, imdb }, title: match.title, year: match.year }
    : await deps.titles.details(match.ref);
  if (known) {
    await showTitle(deps, asker, known, match.poster);
  } else {
    await showCard(deps, asker, { title: match.title, body: text.incomplete });
  }
};

const choiceLabel = ({ ref, title, year }: TitleMatch): string =>
  `${title}${year ? ` (${year})` : ''}${ref.type === 'series' ? ', serie TV' : ''}`;

const showChoices = (deps: AskDependencies, asker: Asker, matches: TitleMatch[]): Promise<void> =>
  showCard(deps, asker, {
    body: text.choose,
    keyboard: [
      ...matches.map((match) => [askButton(choiceLabel(match), 'view', match.ref)]),
      [askButton('Nessuno di questi', 'other')],
    ],
  });

/** Lo stesso testo deve dare gli stessi risultati anche quando si preme "Non è questo". */
const searchQuery = (typed: string): string =>
  extractImdbId(typed) ?? typed.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);

const search = async (deps: AskDependencies, asker: Asker, typed: string): Promise<void> => {
  const query = searchQuery(typed);
  const matches = await searchTitles(deps.titles, query);
  const obvious = matches && obviousMatch(query, matches);
  if (obvious) {
    await showMatch(deps, asker, obvious);
  } else if (matches?.length) {
    await showChoices(deps, asker, matches);
  } else {
    await showCard(deps, asker, { body: matches ? text.notFound : text.searchDown });
  }
};

/** "Non è questo" mostra gli altri risultati della stessa ricerca, senza far riscrivere nulla. */
const showOthers = async (
  deps: AskDependencies,
  asker: Asker,
  { ref }: AskAction
): Promise<void> => {
  const typed = searchedText(asker.query);
  const matches = ref && typed ? ((await searchTitles(deps.titles, searchQuery(typed))) ?? []) : [];
  // Le due fonti usano ID diversi: se TMDB è cambiato nel frattempo, vale il titolo mostrato.
  const shown = cardTitle(asker.query);
  const others = matches.filter(
    (match) =>
      !sameTitle(match.ref, ref!) &&
      !(match.ref.type === ref!.type && match.title === shown?.title && match.year === shown.year)
  );
  if (others.length) {
    await showChoices(deps, asker, others);
  } else {
    await showCard(deps, asker, { body: text.noneOfThese });
  }
};

const undo = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  season?: number
): Promise<void> => {
  const { imdb } = known.ref;
  const cancelled = await cancelRequest(deps, asker.user.id, { imdb, season });
  await showCard(deps, asker, {
    title: known.title,
    body: `${known.year ? `${known.ref.type === 'movie' ? 'Film' : 'Serie TV'} del ${known.year}. ` : ''}${cancelled ? text.cancelled : text.alreadyClosed}`,
    keyboard: cancelled
      ? [
          [
            season === undefined
              ? askButton('Ho cambiato idea', 'ask', known.ref)
              : askButton('Ho cambiato idea', 'season', known.ref, season),
          ],
        ]
      : [],
  });
};

const onTitle = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  action: AskAction
): Promise<void> => {
  const { verb, arg } = action;
  // Sotto un avviso il problema apre un messaggio nuovo, così l'avviso resta leggibile.
  const fromNotice = verb === 'problem' && arg?.match(/^n(\d{0,4})$/);
  if (fromNotice) {
    const season = Number(fromNotice[1]) || undefined;
    await showProblems(deps, { ...asker, query: undefined }, known, season);
    return;
  }
  const number = arg !== undefined && /^\d{1,4}$/.test(arg) ? Number(arg) : undefined;
  if (verb === 'view') {
    await showTitle(deps, asker, known);
  } else if (verb === 'ask') {
    await (known.ref.type === 'movie' ? askFilm : askWholeSeries)(deps, asker, known);
  } else if (verb === 'season' && number) {
    await askSeason(deps, asker, known, number);
  } else if (verb === 'undo') {
    await undo(deps, asker, known, number);
  } else if (verb === 'more') {
    await showMore(deps, asker, known);
  } else if (verb === 'grid') {
    await showSeasons(deps, asker, known);
  } else if (verb === 'follow') {
    await followSeries(deps, asker, known);
  } else if (verb === 'unfollow') {
    await unfollowSeries(deps, asker, known);
  } else if (verb === 'problem') {
    await showProblems(deps, asker, known, number);
  } else if (verb === 'report') {
    await reportProblem(deps, asker, known, arg ?? 'other');
  }
};

/** Pulsanti del percorso semplificato; quelli dei messaggi più vecchi restano ai flussi storici. */
export const handleAskCallback = async (
  query: CallbackQuery,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (!enabled(deps) || !query.message) {
    return false;
  }
  const chat = query.message.chat.id;
  if (query.data === 'start:new') {
    await sendWelcome(deps, chat);
    return true;
  }
  const action = parseAskAction(query.data);
  if (!action) {
    return false;
  }
  const asker: Asker = { user: query.from, chat, query };
  const { verb, ref, arg } = action;
  if (verb === 'other') {
    await showOthers(deps, asker, action);
  } else if (verb === 'help') {
    await showHelp(deps, asker, arg);
  } else if (verb === 'requests') {
    await showMyRequests(deps, asker);
  } else if (ref?.imdb && verb === 'unfollow' && arg === 'list') {
    await stopFollowing(deps, asker.user.id, ref.imdb);
    await showMyRequests(deps, asker);
  } else if (ref && verb === 'detail') {
    await showMyRequest(deps, asker, ref, arg === undefined ? undefined : Number(arg));
  } else if (ref) {
    const known = await knownTitle(deps, ref, query);
    if (known) {
      await onTitle(deps, asker, known, action);
    } else {
      await showCard(deps, asker, { body: text.incomplete });
    }
  }
  return true;
};

const command = (message: Message): string | undefined =>
  message.text?.match(/^\/(\w+)(?:@\w+)?(?:\s|$)/)?.[1].toLowerCase();

/** Comandi e bottoni fissi; quelli non riconosciuti proseguono verso i comandi esistenti. */
export const handleAskCommand = async (
  message: Message,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (!enabled(deps) || message.chat.type !== 'private' || !message.from) {
    return false;
  }
  const asker: Asker = { user: message.from, chat: message.chat.id };
  const name = command(message);
  if (name === 'start') {
    await sendWelcome(deps, message.chat.id);
  } else if (name === 'richieste' || message.text === text.MY_REQUESTS) {
    await showMyRequests(deps, asker);
  } else if (name === 'help' || name === 'aiuto' || message.text === text.HELP) {
    await showHelp(deps, asker);
  } else {
    return false;
  }
  return true;
};

/** Ogni testo libero in privato è un titolo da cercare. */
export const handleAskMessage = async (
  message: Message,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (!enabled(deps) || message.chat.type !== 'private' || !message.from) {
    return false;
  }
  if (!message.text?.trim()) {
    if (message.photo ?? message.voice ?? message.audio ?? message.sticker ?? message.video) {
      await deps.api.sendMessage(message.chat.id, text.onlyText);
    }
    return true;
  }
  if (!(await addProblemNote(deps, message))) {
    const asker = { user: message.from, chat: message.chat.id, source: message.message_id };
    await search(deps, asker, message.text);
  }
  return true;
};
