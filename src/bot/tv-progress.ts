import { refreshClosedTvLog } from './tv-progress-log';
import {
  goalsFromCell,
  goalsCell,
  episodeList,
  remainingEpisodes,
  type EpisodeGoal,
} from '../domain/episode-goals';
import { formatSeason } from '../domain/episode-code';
import { extractImdbId, formatItalianImdbUrl } from '../domain/imdb-identity';
import { isClosed, type RequestRecord } from '../domain/request';
import { seasonState } from '../domain/series-overview';
import { plexCheckOptions, type AvailabilityResult } from '../domain/plex-availability';
import type { SeriesFollow } from '../domain/tv-state';
import { validateCell } from '../domain/request-actions';
import { notification, notificationEvents, deliverTvEvents } from './tv-notifications';
import { tvStates, saveTvState } from './tv-common';
import { tryDeliverRequestLog } from './request-log-delivery';
import { deliverTvIssue } from './tv-issues';
import type { ResolvedDependencies } from './types';
export const aggregateGoalStatus = (
  request: RequestRecord,
  goals: EpisodeGoal[]
): RequestRecord['status'] => {
  const legacyPending =
    request.legacy_verification === 'pending' ||
    (!!request.season_intents &&
      !['verified', 'denied'].includes(request.legacy_verification ?? ''));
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
  const events = notificationEvents(request.episode_events);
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
    const state =
      goal.status === 'satisfied'
        ? 'disponibile'
        : goal.status === 'paused'
          ? 'in attesa'
          : goal.status === 'denied'
            ? 'rifiutata'
            : `parzialmente disponibile; restano ${episodeList(remainingEpisodes(goal))}`;
    events.push({
      ...notification(
        goal.chat,
        `${formatSeason(request.season ?? 0)} · ${goal.generic ? 'stagione richiesta' : episodeList(goal.episodes)}: ${state}.\n${formatItalianImdbUrl(request.id)}${goal.status === 'satisfied' ? '\nBuona visione! Puoi sostenere il servizio con /dona.' : ''}`
      ),
      completion: goal.status === 'satisfied',
    });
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
    episode_events: validateCell(JSON.stringify(events)),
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
    return refreshClosedTvLog(deps, changed);
  }
  await tryDeliverRequestLog(changed, deps);

  return changed;
};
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
    if (goal.generic || goal.language !== 'any' || goal.status !== 'active') {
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
) => {
  const events = notificationEvents(request.episode_events);
  await deliverTvEvents(deps, {
    events: events,
    save: () =>
      deps.store.updateRequest(request, {
        episode_events: validateCell(JSON.stringify(events)),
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
) => {
  if (!follow.active) {
    return;
  }
  const state = seasonState(availability, follow.season);
  if (availability.status !== 'unknown' && state.kind !== 'unnumbered') {
    const present = state.kind === 'present' ? state.episodes : [];
    const fresh = present.filter((n) => !follow.seen.includes(n));
    if (follow.baselineKnown !== false && fresh.length) {
      follow.events.push(
        notification(
          follow.chat,
          `${formatSeason(follow.season)} · ${episodeList(fresh)} aggiunti su Plex. Audio italiano non verificato.\n${formatItalianImdbUrl(follow.imdb)}`
        )
      );
    }
    follow.seen = [...new Set([...follow.seen, ...present])].toSorted((a, b) => a - b);
    follow.baselineKnown = true;
  }
  follow.nextCheck = Date.now() + 30 * 60_000;
  await saveTvState(deps, 'series_follows', follow);
  await deliverTvEvents(deps, {
    events: follow.events,
    save: () => saveTvState(deps, 'series_follows', follow),
    onBlocked: () => {
      follow.active = false;
    },
    deadline: deadline,
  });
};

/** One series per tick. Cursor is saved first, preventing a failing series starving others. */
export const recoverTvSeries = async (
  deps: ResolvedDependencies,
  deadline = Date.now() + 35_000
) => {
  if (!deps.tvFlowEnabled || !deps.store.getEpisodeRequests || Date.now() >= deadline) {
    return;
  }
  try {
    const [requests, states, batches] = await Promise.all([
      deps.store.getEpisodeRequests(),
      tvStates(deps, 'series_follows'),
      tvStates(deps, 'series_request_batches'),
    ]);
    const follows = states.filter(
      (item): item is SeriesFollow =>
        item.kind === 'follow' && item.active && item.nextCheck <= Date.now()
    );
    const dueRequests = requests.filter(
      (request) =>
        !isClosed(request) ||
        request.delivery_status === 'pending' ||
        notificationEvents(request.episode_events).some(
          (event) => !event.delivered && !event.failed && event.retryAt <= Date.now()
        )
    );
    const ids = [
      ...new Set([
        ...dueRequests.map((r) => extractImdbId(r.id)).filter((id): id is string => !!id),
        ...follows.map((f) => f.imdb),
      ]),
    ].toSorted();
    const cursor = batches.find((item) => item.kind === 'cursor');
    const imdb = ids.find((id) => id > (cursor?.kind === 'cursor' ? cursor.after : '')) ?? ids[0];
    if (imdb && Date.now() < deadline) {
      await recoverSelectedSeries(deps, {
        imdb,
        dueRequests,
        follows,
        deadline,
      });
    }
    if (Date.now() < deadline) {
      await recoverOneIssue(deps, deadline);
    }
  } catch {
    console.error('TV reconciliation failed; inspect persisted TV state and worksheet schema.');
  }
};
const recoverSelectedSeries = async (
  deps: ResolvedDependencies,
  target: {
    imdb: string;
    dueRequests: RequestRecord[];
    follows: SeriesFollow[];
    deadline: number;
  }
) => {
  const { imdb, dueRequests, follows, deadline } = target;
  await saveTvState(deps, 'series_request_batches', {
    id: 'cursor',
    kind: 'cursor',
    after: imdb,
  });
  const availability = await deps.plex.find(
    imdb,
    'series',
    plexCheckOptions(deps.metadata, imdb, 'series', {
      skipRecent: true,
    })
  );
  for (const request of dueRequests.filter((r) => extractImdbId(r.id) === imdb)) {
    if (Date.now() >= deadline) {
      break;
    }
    const changed = await reconcileTvRequest(deps, request, availability);
    const refreshed = isClosed(changed) ? await refreshClosedTvLog(deps, changed) : changed;
    await deliverGoalEvents(deps, refreshed, deadline);
  }
  for (const follow of follows.filter((f) => f.imdb === imdb)) {
    if (Date.now() >= deadline) {
      break;
    }
    await reconcileTvFollow(deps, follow, availability, deadline);
  }
};
const recoverOneIssue = async (deps: ResolvedDependencies, deadline: number) => {
  const issues = await tvStates(deps, 'content_issues');
  const issue = issues.find(
    (item) =>
      item.kind === 'issue' &&
      ((!item.deliveryFailed && (item.retryAt ?? 0) <= Date.now()) ||
        item.events.some((e) => !e.delivered && !e.failed && e.retryAt <= Date.now()))
  );
  if (issue?.kind === 'issue') {
    if (!['resolved', 'denied'].includes(issue.status)) {
      await deliverTvIssue(deps, issue);
    }
    await deliverTvEvents(deps, {
      events: issue.events,
      save: () => saveTvState(deps, 'content_issues', issue),
      onBlocked: undefined,
      deadline: deadline,
    });
  }
};
