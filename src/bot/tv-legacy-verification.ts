import { type RequestRecord, requesterIds } from '../domain/request';
import { goalsFromCell } from '../domain/episode-goals';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { validateCell } from '../domain/request-actions';
import { requestNotificationEvents } from '../domain/request-notifications';
import { notification } from './tv-notifications';
import { pendingLegacy } from './tv-admin-view';

/** Prepare the legacy event for the same durable write as the selected goal changes. */
export const verifiedLegacyRequest = (request: RequestRecord): RequestRecord => {
  if (!pendingLegacy(request)) {
    return request;
  }
  const goals = goalsFromCell(request.episode_goals);
  const events = requestNotificationEvents(request.episode_events);
  for (const user of requesterIds(request.users)) {
    events.push(
      notification(
        goals.find((goal) => goal.user === user)?.chat ?? Number(user),
        `La richiesta precedente è stata verificata, compresi i requisiti indicati.\n${formatItalianImdbUrl(request.id)}`,
        user
      )
    );
  }
  return {
    ...request,
    legacy_verification: 'verified',
    episode_events: validateCell(JSON.stringify(events)),
  };
};
export const declinedLegacyRequest = (request: RequestRecord): RequestRecord => {
  if (
    request.legacy_verification !== 'pending' &&
    (!request.season_intents ||
      request.legacy_verification === 'verified' ||
      request.legacy_verification === 'denied')
  ) {
    return request;
  }
  const goals = goalsFromCell(request.episode_goals);
  const events = requestNotificationEvents(request.episode_events);
  for (const user of requesterIds(request.users)) {
    events.push(
      notification(
        goals.find((goal) => goal.user === user)?.chat ?? Number(user),
        `L’ambito della richiesta precedente è stato rifiutato.\n${formatItalianImdbUrl(request.id)}`,
        user
      )
    );
  }
  return {
    ...request,
    legacy_verification: 'denied',
    episode_events: validateCell(JSON.stringify(events)),
  };
};
