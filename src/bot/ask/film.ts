import {
  askButton,
  kindLine,
  showCard,
  type AskDependencies,
  type Asker,
  type Card,
  type KnownTitle,
} from './card';
import { openRequests, requestWhole } from './requests';
import * as text from './texts';

/** Oltre quest'età la scheda può essere superata e Plex va ricontrollato prima di chiedere. */
const FRESH_SECONDS = 60 * 60;

const filmCard = (known: KnownTitle, line: string, keyboard: Card['keyboard']): Card => ({
  title: known.title,
  body: `${kindLine('movie', known.year)} ${line}`,
  keyboard,
});

const checkFilm = (deps: AskDependencies, known: KnownTitle) =>
  deps.plex.find(known.ref.imdb, 'movie', { title: known.title });

const presentCard = (known: KnownTitle): Card =>
  filmCard(known, text.onPlex, [
    [askButton('Ha un problema', 'problem', known.ref)],
    [askButton('Non è questo', 'other', known.ref)],
  ]);

const requestedCard = (known: KnownTitle, line: string): Card =>
  filmCard(known, line, [[askButton('Annulla la richiesta', 'undo', known.ref)]]);

export const showFilm = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  poster?: string
): Promise<void> => {
  const [availability, open] = await Promise.all([
    checkFilm(deps, known),
    openRequests(deps, asker.user.id, known.ref.imdb),
  ]);
  const card =
    availability.status === 'present'
      ? presentCard(known)
      : open.length
        ? requestedCard(known, `Lo hai già chiesto. ${text.promise}`)
        : filmCard(
            known,
            availability.status === 'unknown' ? text.plexUnknown : 'Non c’è ancora su Plex.',
            [
              [askButton('Chiedi questo film', 'ask', known.ref)],
              [askButton('Non è questo', 'other', known.ref)],
            ]
          );
  await showCard(deps, asker, { ...card, poster });
};

/** Un tocco solo: la richiesta parte subito e si può annullare dalla stessa scheda. */
export const askFilm = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const shownAt = asker.query?.message?.date ?? 0;
  if (
    Date.now() / 1000 - shownAt > FRESH_SECONDS &&
    (await checkFilm(deps, known)).status === 'present'
  ) {
    await showCard(deps, asker, presentCard(known));
    return;
  }
  await requestWhole(deps, asker, known);
  await showCard(
    deps,
    asker,
    requestedCard(known, `Fatto, l’ho chiesto a Matteo. ${text.promise}`)
  );
};
