import { buildRequestRecord, requesterIds, type RequestRecord } from '../domain/request';
import { goalsCell, mergeGoal, episodeList, type EpisodeGoal } from '../domain/episode-goals';
import { withRequestAction } from '../domain/request-actions';
import { seasonState } from '../domain/series-overview';
import type { AvailabilityResult } from '../domain/plex-availability';

import type { TvContext } from '../domain/tv-state';
import type { ResolvedDependencies } from './types';
import { assertCanRequest } from './user-limits';
/** Le celle di una riga che dicono di quale titolo si tratta. */
export type TitleCells = Pick<
  RequestRecord,
  'title' | 'year' | 'content_type' | 'metadata_updated_at'
>;
interface RegistrationTarget {
  title: TitleCells;
  context: TvContext;
  season: number;
  goal: EpisodeGoal;
  availability: AvailabilityResult;
  username: string;
}
export const registerTvGoal = async (deps: ResolvedDependencies, target: RegistrationTarget) => {
  const { title, context, season, goal, availability, username } = target;
  const action = `tv:${context.id}:${season}`;
  const replay = await deps.store.getRow({
    action_id: action,
  });
  if (replay) {
    return replay;
  }
  const state = seasonState(availability, season);
  // Language is not inferred from presence; Italian requires an administrator's attestation.
  const satisfied =
    goal.language === 'any' && state.kind === 'present'
      ? goal.episodes.filter((n) => state.episodes.includes(n))
      : [];
  if (!goal.generic && satisfied.length === goal.episodes.length) {
    return undefined;
  }
  const accepted = {
    ...goal,
    satisfied,
  };
  let request = await deps.store.getRow({
    id: context.imdb,
    season,
  });
  if (!request || !requesterIds(request.users).includes(context.user)) {
    await assertCanRequest(deps, context.user);
  }
  const coverage =
    state.kind === 'present'
      ? episodeList(state.episodes)
      : availability.status === 'unknown'
        ? 'Non verificabile'
        : 'Non presente';
  if (request) {
    const update: Partial<RequestRecord> = {
      users: [...new Set([...requesterIds(request.users), context.user])].join('&'),
      episode_goals: mergeGoal(request.episode_goals, accepted),
      ...(!request.episode_goals ? { legacy_verification: 'pending' as const } : {}),
      action_ids: withRequestAction(request.action_ids, action),
      log_coverage: coverage,
      log_observed_at: new Date().toISOString(),
      delivery_status: 'pending',
      delivery_next_retry_at: '',
    };
    await deps.store.updateRequest(request, update);
    request = {
      ...request,
      ...update,
    };
  } else {
    request = {
      ...buildRequestRecord(
        {
          data: context.imdb,
          season,
          from: {
            id: Number(context.user),
            username,
          },
          message: {
            date: Math.floor(Date.now() / 1000),
          },
        },
        deps.logChannel
      ),
      episode_goals: goalsCell([accepted]),
      action_ids: withRequestAction(undefined, action),
      delivery_status: 'pending',
      ...title,
      log_coverage: coverage,
      log_observed_at: new Date().toISOString(),
    };
    await deps.store.saveRequest(request);
  }
  return request;
};
