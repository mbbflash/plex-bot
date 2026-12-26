import type { AvailabilityResult } from '../../domain/plex-availability';
import { plexSince } from '../../domain/plex-format';
import {
  askButton,
  imdbButton,
  showCard,
  titleCard,
  type AskDependencies,
  type Asker,
  type Card,
  type KnownTitle,
} from './card';
import { openRequests, requestWhole } from './requests';
import * as text from './texts';

/** Oltre quest'età la scheda può essere superata e Plex va ricontrollato prima di chiedere. */
const FRESH_SECONDS = 60 * 60;

const checkFilm = (deps: AskDependencies, known: KnownTitle) =>
  deps.plex.find(known.ref.imdb, 'movie', { title: known.title });

/** Da quando si può vedere: conta la copia più vecchia, se il film sta in più librerie. */
const presentCard = (known: KnownTitle, availability: AvailabilityResult): Card => {
  const since = plexSince(
    availability.status === 'present'
      ? availability.entries.map(({ details }) =>
          details.kind === 'movie' ? details.addedAt : undefined
        )
      : []
  );
  return titleCard(
    known,
    `✅ È già su Plex${since ? ` ${since}` : ''}. ${text.enjoy}`,
    [[imdbButton(known)], [askButton('Ha un problema', 'problem', known.ref)]],
    askButton('Non è questo', 'other', known.ref)
  );
};

const requestedCard = (known: KnownTitle, line: string): Card =>
  titleCard(known, line, [
    [askButton('Annulla la richiesta', 'undo', known.ref)],
    [imdbButton(known)],
  ]);

export const showFilm = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const [availability, open] = await Promise.all([
    checkFilm(deps, known),
    openRequests(deps, asker.user.id, known.ref.imdb),
  ]);
  const card =
    availability.status === 'present'
      ? presentCard(known, availability)
      : open.length
        ? requestedCard(known, `⏳ Lo hai già chiesto. ${text.promise}`)
        : titleCard(
            known,
            availability.status === 'unknown' ? text.plexUnknown : text.absent,
            [[askButton('Chiedi questo film', 'ask', known.ref)], [imdbButton(known)]],
            askButton('Non è questo', 'other', known.ref)
          );
  await showCard(deps, asker, card);
};

/** Un tocco solo: la richiesta parte subito e si può annullare dalla stessa scheda. */
export const askFilm = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const shownAt = asker.query?.message?.date ?? 0;
  if (Date.now() / 1000 - shownAt > FRESH_SECONDS) {
    const availability = await checkFilm(deps, known);
    if (availability.status === 'present') {
      await showCard(deps, asker, presentCard(known, availability));
      return;
    }
  }
  await requestWhole(deps, asker, known);
  await showCard(
    deps,
    asker,
    requestedCard(known, `👍 Fatto, l’ho chiesto a Matteo. ${text.promise}`)
  );
};
