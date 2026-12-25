import { normalizeSeason, RequestRecord, requesterIds, sameSeason } from '../domain/request';
import { extractImdbId } from '../domain/imdb-identity';
import { requestActions } from '../domain/request-actions';
import { acceptedSeasonIntents } from '../domain/season-intent';
import { goalsFromCell } from '../domain/episode-goals';

export const assertSavedInstance = (saved: RequestRecord, request: RequestRecord): void => {
  const matchesId =
    saved.id === request.id ||
    (!!extractImdbId(saved.id) && extractImdbId(saved.id) === extractImdbId(request.id));
  const intents = acceptedSeasonIntents(saved.season_intents);
  if (
    !matchesId ||
    !sameSeason(saved.season, request.season) ||
    (request.episode_goals !== undefined && saved.episode_goals !== request.episode_goals) ||
    saved.timestamp !== request.timestamp ||
    requesterIds(request.users).some((user) => !requesterIds(saved.users).includes(user)) ||
    requestActions(request.action_ids).some(
      (action) => !requestActions(saved.action_ids).includes(action)
    ) ||
    acceptedSeasonIntents(request.season_intents).some(
      (item) =>
        !intents.some(
          (existing) =>
            JSON.stringify(existing.intent) === JSON.stringify(item.intent) &&
            item.users.every((user) => existing.users.includes(user))
        )
    )
  ) {
    throw new Error('Persisted request does not match attempted write');
  }
};

export const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const normalized = String(value).trim();
  return normalized || undefined;
};

const requestStatus = (value: unknown): RequestRecord['status'] =>
  value === '' ||
  value === 'attesa' ||
  value === 'completata' ||
  value === 'declinata' ||
  value === 'annullata'
    ? value
    : undefined;

export const toRequestRecord = (value: Record<string, unknown>): RequestRecord => {
  const episodeGoals = optionalString(value.episode_goals);
  goalsFromCell(episodeGoals);
  const contentType = value.content_type;
  const season = normalizeSeason(value.season);
  const deliveryStatus = value.delivery_status;
  const attempts = optionalString(value.delivery_attempts);
  const retryAt = optionalString(value.delivery_next_retry_at);
  if (retryAt && !Number.isFinite(Date.parse(retryAt))) {
    throw new Error('Invalid delivery retry time');
  }
  if (attempts && (!/^\d+$/.test(attempts) || !Number.isSafeInteger(Number(attempts)))) {
    throw new Error('Invalid delivery attempt count');
  }
  if (
    deliveryStatus &&
    !['pending', 'sending', 'delivered', 'failed'].includes(String(deliveryStatus))
  ) {
    throw new Error('Invalid delivery state');
  }
  return {
    request_id: optionalString(value.request_id),
    action_ids: optionalString(value.action_ids),
    season_intents: optionalString(value.season_intents),
    episode_goals: episodeGoals,
    episode_events: optionalString(value.episode_events),
    legacy_verification:
      value.legacy_verification === 'pending' ||
      value.legacy_verification === 'verified' ||
      value.legacy_verification === 'denied'
        ? value.legacy_verification
        : undefined,
    id: String(value.id ?? ''),
    ...(season === undefined ? {} : { season }),
    madeby: String(value.madeby ?? ''),
    users: String(value.users ?? ''),
    timestamp: String(value.timestamp ?? ''),
    chat_id: optionalString(value.chat_id),
    msg_id: optionalString(value.msg_id),
    status: requestStatus(value.status),
    title: optionalString(value.title),
    year: optionalString(value.year),
    content_type: contentType === 'movie' || contentType === 'series' ? contentType : undefined,
    metadata_updated_at: optionalString(value.metadata_updated_at),
    delivery_status: deliveryStatus
      ? (deliveryStatus as RequestRecord['delivery_status'])
      : undefined,
    delivery_attempts: attempts ? Number(attempts) : undefined,
    delivery_next_retry_at: retryAt,
    log_kind: optionalString(value.log_kind),
    log_coverage: optionalString(value.log_coverage),
    log_observed_at: optionalString(value.log_observed_at),
  };
};
