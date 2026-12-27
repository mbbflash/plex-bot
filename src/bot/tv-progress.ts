import { pendingLegacy } from '../domain/legacy-request';
import { refreshRequestPanel } from './tv-progress-log';
import {
  goalsFromCell,
  goalsCell,
  remainingEpisodes,
  type EpisodeGoal,
} from '../domain/episode-goals';
import { isClosed, type RequestRecord } from '../domain/request';
import { seasonState } from '../domain/series-overview';
import type { AvailabilityResult } from '../domain/plex-availability';
import type { SeriesFollow } from '../domain/tv-state';
import { requestNotificationEvents } from '../domain/request-notifications';
import { deliverNotificationEvents } from './tv-notifications';
import { saveTvState } from './tv-common';
import { tryDeliverRequestLog } from './request-log-delivery';
import { followNotice, goalNotice } from './ask/notices';
import type { ResolvedDependencies } from './types';
export const aggregateGoalStatus = (
  request: RequestRecord,
  goals: EpisodeGoal[]
): RequestRecord['status'] => {
  const legacyPending = pendingLegacy(request);
  if (
    !legacyPending &&
    request.legacy_verification !== 'denied' &&
    goals.every((goal) => goal.status === 'satisfied')
  ) {
    return 'completata';
  }
  if (
    !legacyPending &&
    goals.every((goal) => goal.status === 'satisfied' || goal.status === 'denied')
  ) {
    return 'declinata';
  }
  return goals.some((goal) => goal.status === 'paused') ? 'attesa' : '';
};
export const persistGoalProgress = async (
  deps: ResolvedDependencies,
  request: RequestRecord,
  change: (goal: EpisodeGoal, index: number) => void,
  options: { force?: boolean } = {}
) => {
  const { force = false } = options;
  const goals = goalsFromCell(request.episode_goals);
  const events = requestNotificationEvents(request.episode_events);
  const before = goals.map((goal) => JSON.stringify(goal));
  goals.forEach(change);
  for (let i = 0; i < goals.length; i++) {
    const goal = goals[i];
    if (!goal.generic && goal.status === 'active' && !remainingEpisodes(goal).length) {
      goal.status = 'satisfied';
    }
    if (JSON.stringify(goal) === before[i]) {
      continue;
    }
    events.push({ ...goalNotice(request, goal, Boolean(deps.donationUrl)), user: goal.user });
  }
  if (
    !force &&
    goals.every((goal, index) => JSON.stringify(goal) === before[index]) &&
    aggregateGoalStatus(request, goals) === request.status
  ) {
    return request;
  }
  const status = aggregateGoalStatus(request, goals);
  const update: Partial<RequestRecord> = {
    episode_goals: goalsCell(goals),
    episode_events: JSON.stringify(events),
    ...(request.legacy_verification ? { legacy_verification: request.legacy_verification } : {}),
    status,
    delivery_status: 'pending',
    ...(status === 'completata' || status === 'declinata'
      ? {
          delivery_attempts: 0,
        }
      : {}),
    delivery_next_retry_at: '',
  };
  await deps.store.updateRequest(request, update);
  const changed = {
    ...request,
    ...update,
  };
  // Closed requests still retain their canonical panel; close it without a new delivery.
  if (isClosed(changed)) {
    return refreshRequestPanel(deps, changed);
  }
  await tryDeliverRequestLog(changed, deps);

  return changed;
};
/** Poco meno del giro di 30 minuti, così il giro successivo trova sempre la serie da controllare. */
const CHECK_AGAIN_MS = 25 * 60_000;

/** Solo gli episodi in qualsiasi lingua si chiudono da soli; l'audio italiano lo conferma chi gestisce. */
const reconcilable = (goal: EpisodeGoal): boolean =>
  !goal.generic && goal.language === 'any' && goal.status === 'active';

export const needsPlexCheck = (request: RequestRecord): boolean =>
  !isClosed(request) && goalsFromCell(request.episode_goals).some(reconcilable);

export const reconcileTvRequest = (
  deps: ResolvedDependencies,
  request: RequestRecord,
  availability: AvailabilityResult
) => {
  if (isClosed(request) || request.season === undefined || availability.status === 'unknown') {
    return Promise.resolve(request);
  }
  const state = seasonState(availability, request.season);
  if (state.kind !== 'present') {
    return Promise.resolve(request);
  }
  return persistGoalProgress(deps, request, (goal) => {
    if (!reconcilable(goal)) {
      return;
    }
    goal.satisfied = [
      ...new Set([...goal.satisfied, ...goal.episodes.filter((n) => state.episodes.includes(n))]),
    ].toSorted((a, b) => a - b);
  });
};
export const deliverGoalEvents = async (
  deps: ResolvedDependencies,
  request: RequestRecord,
  deadline?: number
): Promise<number> => {
  const events = requestNotificationEvents(request.episode_events);
  return deliverNotificationEvents(deps, {
    events: events,
    save: () =>
      deps.store.updateRequest(request, {
        episode_events: JSON.stringify(events),
      }),
    onBlocked: undefined,
    deadline: deadline,
  });
};
export const reconcileTvFollow = async (
  deps: ResolvedDependencies,
  follow: SeriesFollow,
  availability: AvailabilityResult,
  deadline?: number
): Promise<number> => {
  if (!follow.active) {
    return 0;
  }
  const state = seasonState(availability, follow.season);
  if (availability.status !== 'unknown' && state.kind !== 'unnumbered') {
    const present = state.kind === 'present' ? state.episodes : [];
    const fresh = present.filter((n) => !follow.seen.includes(n));
    if (follow.baselineKnown !== false && fresh.length) {
      follow.events.push({
        ...followNotice(follow, fresh),
        user: follow.user,
      });
    }
    follow.seen = [...new Set([...follow.seen, ...present])].toSorted((a, b) => a - b);
    follow.baselineKnown = true;
  }
  follow.nextCheck = Date.now() + CHECK_AGAIN_MS;
  await saveTvState(deps, 'series_follows', follow);
  return deliverNotificationEvents(deps, {
    events: follow.events,
    save: () => saveTvState(deps, 'series_follows', follow),
    onBlocked: () => {
      follow.active = false;
    },
    deadline: deadline,
  });
};
