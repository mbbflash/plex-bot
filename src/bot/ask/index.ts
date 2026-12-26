import type { CallbackQuery, Message } from 'grammy/types';
import type { ContentType } from '../../domain/content-type';
import { extractImdbId } from '../../domain/imdb-identity';
import {
  sameTitle,
  searchTitles,
  type TitleMatch,
  type TitleRef,
} from '../../domain/title-catalog';
import { startSelection } from '../start-menu';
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
import { mainKeyboard, sendWelcome, showHelp } from './help';
import { showMyRequest, showMyRequests } from './my-requests';
import { addProblemNote, reportProblem, showProblems } from './problems';
import { cancelRequest } from './requests';
import {
  askNewEpisodes,
  askSeason,
  askWholeSeries,
  showMore,
  showSeasons,
  showSeries,
} from './series';
import * as text from './texts';

const MAX_TITLE = 100;

const enabled = (deps: ResolvedDependencies): deps is AskDependencies =>
  !!deps.simpleFlow && !!deps.titles;

const showTitle = (deps: AskDependencies, asker: Asker, known: KnownTitle): Promise<void> =>
  known.ref.type === 'movie' ? showFilm(deps, asker, known) : showSeries(deps, asker, known);

const showMatch = async (deps: AskDependencies, asker: Asker, match: TitleMatch): Promise<void> => {
  const { imdb } = match.ref;
  const known = imdb
    ? { ref: { ...match.ref, imdb }, title: match.title, year: match.year }
    : await deps.titles.details(match.ref);
  if (known) {
    await showTitle(deps, asker, known);
  } else {
    await showCard(deps, asker, {
      title: match.title,
      body: text.incomplete,
      keyboard: [[askButton('Non è questo', 'other', match.ref)]],
    });
  }
};

/** Lo stesso testo deve dare gli stessi risultati anche quando si preme "Non è questo". */
const searchQuery = (typed: string): string =>
  extractImdbId(typed) ?? typed.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);

/**
 * Fa una domanda a cui Telegram aggancia la risposta: da lì si sa se cercare un film o una serie.
 * Finché si risponde i bottoni fissi spariscono; tornano con il messaggio che segue.
 */
const ask = (
  deps: AskDependencies,
  chat: number,
  question: keyof typeof text.questions,
  type: ContentType
) =>
  deps.api.sendMessage(chat, text.questions[question][type], {
    reply_markup: { force_reply: true, input_field_placeholder: 'Scrivi il titolo' },
  });

/** Propone un solo titolo, il più probabile. */
const propose = async (
  deps: AskDependencies,
  asker: Asker,
  matches: TitleMatch[] | undefined,
  type: ContentType
): Promise<void> => {
  if (matches?.length) {
    await showMatch(deps, asker, matches[0]);
  } else if (matches) {
    await ask(deps, asker.chat, 'notFound', type);
  } else {
    await showCard(deps, asker, { body: text.searchDown });
  }
};

/** Il titolo resta nel messaggio a cui si risponde: dopo la scelta non va riscritto. */
const askKind = (deps: AskDependencies, asker: Asker): Promise<void> =>
  showCard(deps, asker, {
    body: text.which,
    keyboard: [
      [
        askButton(text.KINDS.movie, 'kind', undefined, 'movie'),
        askButton(text.KINDS.series, 'kind', undefined, 'series'),
      ],
    ],
  });

const search = async (deps: AskDependencies, asker: Asker, message: Message): Promise<void> => {
  const query = searchQuery(message.text!);
  const prompt = message.reply_to_message;
  const type = prompt?.from?.is_bot ? text.askedKind(prompt.text) : undefined;
  if (type) {
    const [matches] = await Promise.all([
      // Con un link di IMDb vale il titolo indicato, anche se il tipo scelto è un altro.
      searchTitles(deps.titles, query, extractImdbId(query) ? undefined : type),
      deps.api.sendMessage(asker.chat, text.searching, mainKeyboard),
    ]);
    await propose(deps, asker, matches, type);
    return;
  }
  const [linked] = extractImdbId(query) ? ((await deps.titles.search(query)) ?? []) : [];
  await (linked ? showMatch(deps, asker, linked) : askKind(deps, asker));
};

const searchKind = async (
  deps: AskDependencies,
  asker: Asker,
  type: ContentType
): Promise<void> => {
  const typed = searchedText(asker.query);
  if (typed) {
    await propose(deps, asker, await searchTitles(deps.titles, searchQuery(typed), type), type);
  } else {
    await ask(deps, asker.chat, 'title', type);
  }
};

/**
 * Le due fonti usano ID diversi: se TMDB è cambiato nel frattempo, vale il titolo mostrato. Prima però
 * conta l'ID, perché due omonimi dello stesso anno si ripresenterebbero senza fine.
 */
const position = (
  matches: TitleMatch[],
  ref: TitleRef,
  shown: ReturnType<typeof cardTitle>
): number => {
  const same = matches.findIndex((match) => sameTitle(match.ref, ref));
  return same >= 0
    ? same
    : matches.findIndex(({ title, year }) => title === shown?.title && year === shown.year);
};

/** "Non è questo" passa al titolo successivo della stessa ricerca, senza far riscrivere nulla. */
const showNext = async (deps: AskDependencies, asker: Asker, ref: TitleRef): Promise<void> => {
  const typed = searchedText(asker.query);
  const matches = typed ? await searchTitles(deps.titles, searchQuery(typed), ref.type) : [];
  const next = matches?.[position(matches, ref, cardTitle(asker.query)) + 1];
  if (next) {
    await showMatch(deps, asker, next);
  } else if (matches) {
    // L'ultima scheda resta com'è: chi ha premuto per sbaglio può ancora chiederla.
    await ask(deps, asker.chat, 'noMore', ref.type);
  } else {
    await showCard(deps, asker, { body: text.searchDown });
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
    imdb,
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
  } else if (verb === 'fresh' && number) {
    await askNewEpisodes(deps, asker, known, number);
  } else if (verb === 'undo') {
    await undo(deps, asker, known, number);
  } else if (verb === 'more') {
    await showMore(deps, asker, known);
  } else if (verb === 'grid') {
    await showSeasons(deps, asker, known, number);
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
  const selected = startSelection(query.data);
  if (selected) {
    await ask(deps, chat, 'title', selected);
    return true;
  }
  const action = parseAskAction(query.data);
  if (!action) {
    return false;
  }
  const asker: Asker = { user: query.from, chat, query };
  const { verb, ref, arg } = action;
  if (verb === 'kind') {
    await searchKind(deps, asker, arg === 'series' ? 'series' : 'movie');
  } else if (verb === 'other') {
    await (ref ? showNext(deps, asker, ref) : askKind(deps, asker));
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
  const kind = (['movie', 'series'] as const).find((type) => message.text === text.KINDS[type]);
  if (name === 'start') {
    await sendWelcome(deps, message.chat.id);
  } else if (name === 'richieste' || message.text === text.MY_REQUESTS) {
    await showMyRequests(deps, asker);
  } else if (kind) {
    await ask(deps, message.chat.id, 'title', kind);
  } else if (name === 'help' || name === 'aiuto' || message.text === text.HELP) {
    await showHelp(deps, asker);
  } else {
    return false;
  }
  return true;
};

/** Ogni testo libero in privato è un titolo; se manca la scelta tra film e serie, la si chiede. */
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
    await search(deps, asker, message);
  }
  return true;
};
