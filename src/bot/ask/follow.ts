import { createHash } from 'node:crypto';
import { seasonState } from '../../domain/series-overview';
import { plexSeasons } from '../../domain/series-plan';
import type { SeriesFollow } from '../../domain/tv-state';
import { saveTvState, tvStates } from '../tv-common';
import { assertCanFollow } from '../user-limits';
import {
  askButton,
  kindLine,
  showCard,
  type AskDependencies,
  type Asker,
  type KnownTitle,
} from './card';

/** Stessa chiave delle stagioni seguite dal percorso precedente, per non creare doppioni. */
const followId = (user: number, imdb: string, season: number): string =>
  createHash('sha256').update(`${user}:${imdb}:${season}`).digest('hex').slice(0, 32);

export const activeFollows = async (deps: AskDependencies, user: number): Promise<SeriesFollow[]> =>
  (await tvStates(deps, 'series_follows')).filter(
    (item): item is SeriesFollow =>
      item.kind === 'follow' && item.user === String(user) && item.active
  );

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
    const state = seasonState(availability, season);
    await saveTvState(deps, 'series_follows', {
      id: followId(asker.user.id, imdb, season),
      kind: 'follow',
      user: String(asker.user.id),
      chat: asker.chat,
      imdb,
      season,
      title: known.title,
      active: true,
      baselineKnown: availability.status !== 'unknown' && state.kind !== 'unnumbered',
      seen: state.kind === 'present' ? state.episodes : [],
      nextCheck: Date.now(),
      events: [],
    });
  }
  await showCard(deps, asker, {
    title: known.title,
    imdb: known.ref.imdb,
    body: `${kindLine('series', known.year)} Va bene, ti scrivo quando su Plex arrivano nuovi episodi.`,
    keyboard: [
      [askButton('Non avvisarmi più', 'unfollow', known.ref)],
      [askButton('Indietro', 'view', known.ref)],
    ],
  });
};

export const stopFollowing = async (
  deps: AskDependencies,
  user: number,
  imdb: string
): Promise<void> => {
  const follows = (await activeFollows(deps, user)).filter((item) => item.imdb === imdb);
  for (const follow of follows) {
    await saveTvState(deps, 'series_follows', { ...follow, active: false });
  }
};

export const unfollowSeries = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  await stopFollowing(deps, asker.user.id, known.ref.imdb);
  await showCard(deps, asker, {
    title: known.title,
    imdb: known.ref.imdb,
    body: `${kindLine('series', known.year)} Va bene, non ti avviso più dei nuovi episodi.`,
    keyboard: [[askButton('Avvisami di nuovo', 'follow', known.ref)]],
  });
};
