import type { Message } from 'grammy/types';
import type { ContentType } from '../../domain/content-type';
import { extractImdbId } from '../../domain/imdb-identity';
import {
  sameTitle,
  searchTitles,
  type TitleMatch,
  type TitleRef,
} from '../../domain/title-catalog';
import { singleLine } from '../../domain/user-text';
import { askButton, cardTitle, searchedText, type AskDependencies, type Asker } from './card';
import { bold } from './rich';
import { answeredQuestion, change, homeRow, say } from './screen';
import { askTitle, proposal, stuck } from './screens';
import * as text from './texts';

const MAX_TITLE = 100;

/** Lo stesso testo deve dare gli stessi risultati anche quando si preme "No, un altro". */
const searchQuery = (typed: string): string =>
  extractImdbId(typed) ?? typed.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);

const lookUp = (deps: AskDependencies, typed: string, wanted: text.Wanted) =>
  searchTitles(deps.titles, searchQuery(typed), text.preferredKind(wanted));

/** Propone un solo titolo: dopo un no prende il posto di quello rifiutato, nello stesso messaggio. */
const propose = async (
  deps: AskDependencies,
  asker: Asker,
  match: TitleMatch,
  wanted: text.Wanted
): Promise<void> => {
  const { imdb } = match.ref;
  const known = imdb
    ? { ref: { ...match.ref, imdb }, title: match.title, year: match.year }
    : await deps.titles.details(match.ref);
  await change(
    deps,
    asker,
    known
      ? proposal(known, wanted)
      : {
          pieces: [bold(match.title), `\n${text.incomplete}`],
          rereads: true,
          keyboard: [
            [askButton('Un altro titolo', 'other', match.ref, text.wantedCodes[wanted])],
            homeRow(),
          ],
        }
  );
};

const showDown = (deps: AskDependencies, asker: Asker, wanted: text.Wanted): Promise<void> =>
  say(deps, asker, {
    pieces: [text.searchDown],
    rereads: true,
    keyboard: [[askButton('Riprova', 'kind', undefined, text.wantedCodes[wanted])], homeRow()],
  });

export const search = async (
  deps: AskDependencies,
  asker: Asker,
  target: { typed: string; wanted: text.Wanted; again?: boolean }
): Promise<void> => {
  const { typed, wanted, again } = target;
  const matches = await lookUp(deps, typed, wanted);
  if (matches?.length) {
    await propose(deps, asker, matches[0], wanted);
  } else if (!matches) {
    await showDown(deps, asker, wanted);
  } else if (again) {
    await say(deps, asker, stuck());
  } else {
    await askTitle(deps, asker, wanted, {
      question: 'notFound',
      before: `Non trovo “${singleLine(typed, MAX_TITLE)}”.`,
    });
  }
};

/** Chi risponde senza citare la domanda sta comunque rispondendo all'ultima. */
export const searchMessage = (
  deps: AskDependencies,
  asker: Asker,
  message: Message
): Promise<void> => {
  const { wanted, again } = text.asked(answeredQuestion(deps, message)) ?? {
    wanted: 'any' as const,
    again: false,
  };
  return search(deps, asker, { typed: message.text!, wanted, again });
};

/** Film o serie: si chiede il titolo, oppure si cerca di nuovo quello già scritto. */
export const searchKind = async (deps: AskDependencies, asker: Asker, arg = ''): Promise<void> => {
  // Le parole intere sono dei pulsanti che scelgono il tipo, le lettere di "Riprova".
  const [kind] = arg.split(':');
  const wanted = text.wantedOf(kind) ?? (kind === 'series' ? 'series' : 'movie');
  const typed = searchedText(asker.query);
  await (typed ? search(deps, asker, { typed, wanted }) : askTitle(deps, asker, wanted));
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

/** "No, un altro" passa al titolo successivo della stessa ricerca, senza far riscrivere nulla. */
export const showNext = async (
  deps: AskDependencies,
  asker: Asker,
  ref: TitleRef,
  arg?: string
): Promise<void> => {
  // Le schede di prima non dicono che cosa si cercava: vale il tipo mostrato.
  const wanted: text.Wanted = text.wantedOf(arg) ?? (ref.type as ContentType);
  const typed = searchedText(asker.query);
  const matches = typed ? await lookUp(deps, typed, wanted) : [];
  const next = matches?.[position(matches, ref, cardTitle(asker.query)) + 1];
  if (next) {
    await propose(deps, asker, next, wanted);
  } else if (matches) {
    await askTitle(deps, asker, wanted, {
      question: 'noMore',
      before: 'Non ho altri titoli da proporti.',
    });
  } else {
    await showDown(deps, asker, wanted);
  }
};
