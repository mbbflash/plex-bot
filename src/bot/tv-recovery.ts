import { extractImdbId } from '../domain/imdb-identity';
import type { AvailabilityResult } from '../domain/plex-availability';
import { isClosed, type RequestRecord } from '../domain/request';
import { requestNotificationEvents } from '../domain/request-notifications';
import type { SeriesFollow } from '../domain/tv-state';
import { followNextSeasons } from './ask/follow';
import { logCallbackFailure } from './callback-feedback';
import { saveTvState, tvStates } from './tv-common';
import {
  deliverGoalEvents,
  needsPlexCheck,
  reconcileTvFollow,
  reconcileTvRequest,
} from './tv-progress';
import { refreshRequestPanel } from './tv-progress-log';
import type { ResolvedDependencies } from './types';

/**
 * Cloudflare Free ammette 50 chiamate esterne per esecuzione. Rileggere la libreria ne costa circa
 * 16, ogni serie una o due e ogni avviso una: chi resta fuori passa all'esecuzione successiva.
 */
export const SERIES_PER_PASS = 5;
export const NOTICES_PER_PASS = 15;

/** Una serie già controllata non torna nello stesso giro, nemmeno se il controllo è fallito. */
export interface SeriesRound {
  checked: Set<string>;
  notices: number;
}
export const newSeriesRound = (): SeriesRound => ({ checked: new Set(), notices: 0 });

interface PassOptions {
  round: SeriesRound;
  deadline: number;
  /** Una serie per turno di coda: tra una e l'altra il bot risponde a chi sta scrivendo. */
  turn: <Value>(work: () => Promise<Value>) => Promise<Value>;
}

interface DueSeries {
  imdb: string;
  requests: RequestRecord[];
  follows: SeriesFollow[];
  /** L'ultima stagione seguita da ogni persona, anche se non è ancora da controllare. */
  highest: Map<string, number>;
}

const isDue = (request: RequestRecord): boolean => {
  if (isClosed(request) && request.delivery_status === 'pending') {
    return true;
  }
  try {
    return (
      needsPlexCheck(request) ||
      requestNotificationEvents(request.episode_events).some(
        (event) => !event.delivered && !event.failed && event.retryAt <= Date.now()
      )
    );
  } catch {
    // Una riga illeggibile fallisce nel proprio turno, senza fermare le altre serie.
    return true;
  }
};

/** La prossima serie dopo l'ultima controllata, in ordine circolare. */
const nextSeries = async (
  deps: ResolvedDependencies,
  { checked }: SeriesRound
): Promise<DueSeries | undefined> => {
  const [requests, states, batches] = await Promise.all([
    deps.store.getEpisodeRequests!(),
    tvStates(deps, 'series_follows'),
    tvStates(deps, 'series_request_batches'),
  ]);
  const active = states.filter(
    (item): item is SeriesFollow => item.kind === 'follow' && item.active
  );
  const follows = active.filter((item) => item.nextCheck <= Date.now());
  const due = requests.filter(isDue);
  const ids = [
    ...new Set([
      ...due.map((request) => extractImdbId(request.id)).filter((id): id is string => !!id),
      ...follows.map((follow) => follow.imdb),
    ]),
  ]
    .filter((id) => !checked.has(id))
    .toSorted();
  const cursor = batches.find((item) => item.kind === 'cursor');
  const after = cursor?.kind === 'cursor' ? cursor.after : '';
  const imdb = ids.find((id) => id > after) ?? ids[0];
  return imdb
    ? {
        imdb,
        requests: due.filter((request) => extractImdbId(request.id) === imdb),
        follows: follows.filter((follow) => follow.imdb === imdb),
        highest: new Map(
          active
            .filter((follow) => follow.imdb === imdb)
            .toSorted((a, b) => a.season - b.season)
            .map(({ user, season }) => [user, season])
        ),
      }
    : undefined;
};

const availabilityOf = (
  deps: ResolvedDependencies,
  { imdb, requests, follows }: DueSeries
): Promise<AvailabilityResult> | AvailabilityResult =>
  follows.length || requests.some(needsPlexCheck)
    ? // Senza titolo: la ricerca veloce aggiungerebbe chiamate, e la libreria è già in memoria.
      deps.plex.find(imdb, 'series', { skipRecent: true })
    : { status: 'unknown', reason: 'disabled' };

const checkSeries = async (
  deps: ResolvedDependencies,
  series: DueSeries,
  { round, deadline }: Pick<PassOptions, 'round' | 'deadline'>
): Promise<void> => {
  const availability = await availabilityOf(deps, series);
  // Chi non è ancora stato avvisato resta da controllare nella prossima esecuzione.
  const full = () => round.notices >= NOTICES_PER_PASS && round.checked.delete(series.imdb);
  for (const request of series.requests) {
    if (Date.now() >= deadline || full()) {
      return;
    }
    const changed = isClosed(request)
      ? await refreshRequestPanel(deps, request)
      : await reconcileTvRequest(deps, request, availability);
    round.notices += await deliverGoalEvents(deps, changed, deadline);
  }
  for (const follow of series.follows) {
    if (Date.now() >= deadline || full()) {
      return;
    }
    if (await deps.excluded?.(follow.user)) {
      await saveTvState(deps, 'series_follows', { ...follow, active: false });
      continue;
    }
    if (follow.season === series.highest.get(follow.user)) {
      await followNextSeasons(deps, follow, availability);
    }
    round.notices += await reconcileTvFollow(deps, follow, availability, deadline);
  }
};

/** Cursor is saved first, preventing a failing series from starving the others. */
const recoverNextSeries = async (
  deps: ResolvedDependencies,
  options: Pick<PassOptions, 'round' | 'deadline'>
): Promise<boolean> => {
  try {
    const series = await nextSeries(deps, options.round);
    if (!series) {
      return false;
    }
    options.round.checked.add(series.imdb);
    await saveTvState(deps, 'series_request_batches', {
      id: 'cursor',
      kind: 'cursor',
      after: series.imdb,
    });
    try {
      await checkSeries(deps, series, options);
    } catch (error) {
      logCallbackFailure('series-recovery', error);
    }
    return true;
  } catch (error) {
    logCallbackFailure('series-recovery', error);
    return false;
  }
};

/** Controlla fino a cinque serie; `true` se ne può restare qualcuna da controllare. */
export const recoverSeriesPass = async (
  deps: ResolvedDependencies,
  { round, deadline, turn }: PassOptions
): Promise<boolean> => {
  if (!deps.store.getEpisodeRequests) {
    return false;
  }
  round.notices = 0;
  for (let count = 0; count < SERIES_PER_PASS; count += 1) {
    if (Date.now() >= deadline || round.notices >= NOTICES_PER_PASS) {
      return true;
    }
    if (!(await turn(() => recoverNextSeries(deps, { round, deadline })))) {
      return false;
    }
  }
  return true;
};
