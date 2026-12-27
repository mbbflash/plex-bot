import { createHash } from 'node:crypto';
import type { AvailabilityResult } from '../../domain/plex-availability';
import { seasonState } from '../../domain/series-overview';
import { plexSeasons } from '../../domain/series-plan';
import type { SeriesFollow } from '../../domain/tv-state';
import { saveTvState, tvStates } from '../tv-common';
import type { ResolvedDependencies } from '../types';
import { assertCanFollow } from '../user-limits';
import type { AskDependencies, Asker, KnownTitle } from './card';
import { bold } from './rich';
import { say } from './screen';
import { ending } from './screens';

/** Stessa chiave delle stagioni seguite dal percorso precedente, per non creare doppioni. */
const followId = (user: string, imdb: string, season: number): string =>
  createHash('sha256').update(`${user}:${imdb}:${season}`).digest('hex').slice(0, 32);

/** Gli episodi già su Plex non si annunciano, a meno che la stagione sia arrivata adesso. */
const newFollow = (
  person: Pick<SeriesFollow, 'user' | 'chat' | 'imdb' | 'title'>,
  season: number,
  availability: AvailabilityResult,
  justArrived = false
): SeriesFollow => {
  const state = seasonState(availability, season);
  return {
    ...person,
    id: followId(person.user, person.imdb, season),
    kind: 'follow',
    season,
    active: true,
    baselineKnown: availability.status !== 'unknown' && state.kind !== 'unnumbered',
    seen: state.kind === 'present' && !justArrived ? state.episodes : [],
    nextCheck: Date.now(),
    events: [],
  };
};

/**
 * Chi segue una serie la segue fino in fondo: quando su Plex arriva l'ultima stagione seguita si
 * aggiunge la successiva. Va chiamata prima di aggiornare `follow`, la più alta della persona.
 */
export const followNextSeasons = async (
  deps: ResolvedDependencies,
  { user, chat, imdb, title, season: highest, baselineKnown, seen }: SeriesFollow,
  availability: AvailabilityResult
): Promise<void> => {
  const present = plexSeasons(availability);
  const latest = present.at(-1);
  if (latest === undefined || latest < highest) {
    return;
  }
  const justArrived = baselineKnown !== false && !seen.length;
  const later = present.filter((season) => season > highest);
  // Chi era rimasto indietro riparte dall'ultima, come chi inizia adesso.
  for (const season of [...(justArrived ? later : later.slice(-1)), latest + 1]) {
    const next = newFollow({ user, chat, imdb, title }, season, availability, justArrived);
    await saveTvState(deps, 'series_follows', next);
  }
};

export const activeFollows = async (
  deps: AskDependencies,
  user: number
): Promise<SeriesFollow[]> =>
  deps.store.listTvState
    ? (await tvStates(deps, 'series_follows')).filter(
        (item): item is SeriesFollow =>
          item.kind === 'follow' && item.user === String(user) && item.active
      )
    : [];

/** Segue la stagione in corso e la successiva: "nuovi episodi" per chi guarda vuol dire entrambe. */
export const followSeries = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const { imdb } = known.ref;
  const availability = await deps.plex.find(imdb, 'series', { title: known.title });
  const latest = plexSeasons(availability).at(-1);
  const follows = await activeFollows(deps, asker.user.id);
  const active = follows.filter((item) => item.imdb === imdb);
  const wanted = (latest === undefined ? [1] : [latest, latest + 1]).filter(
    (season) => !active.some((item) => item.season === season)
  );
  assertCanFollow(follows, wanted.length);
  for (const season of wanted) {
    const person = { user: String(asker.user.id), chat: asker.chat, imdb, title: known.title };
    await saveTvState(deps, 'series_follows', newFollow(person, season, availability));
  }
  await say(
    deps,
    asker,
    ending(
      '✅ Fatto!',
      ['Quando su Plex arrivano nuovi episodi di ', bold(known.title), ' ti scrivo io.'],
      { imdb }
    )
  );
};

export const unfollowSeries = async (
  deps: AskDependencies,
  asker: Asker,
  imdb: string
): Promise<void> => {
  const follows = (await activeFollows(deps, asker.user.id)).filter((item) => item.imdb === imdb);
  for (const follow of follows) {
    await saveTvState(deps, 'series_follows', { ...follow, active: false });
  }
  await say(
    deps,
    asker,
    ending('✅ Fatto!', [
      'Non ti avviso più dei nuovi episodi di ',
      bold(follows[0]?.title ?? 'questa serie'),
      '.',
    ])
  );
};
