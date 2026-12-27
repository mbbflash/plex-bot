import type { Message } from 'grammy/types';
import { type RequestRecord, isClosed, requesterIds } from '../domain/request';
import type { TvContext } from '../domain/tv-state';
import type { ResolvedDependencies } from './types';
import { goalsFromCell } from '../domain/episode-goals';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { validateCell } from '../domain/request-actions';
import { aggregateGoalStatus, deliverGoalEvents } from './tv-progress';
import { notification, notificationEvents } from './tv-notifications';
import { saveTvState, tvPrompt } from './tv-common';
import { refreshClosedTvLog } from './tv-progress-log';
import { tryDeliverRequestLog } from './request-log-delivery';
import { pendingLegacy } from './tv-admin-view';

/** Prepare the legacy event for the same durable write as the selected goal changes. */
export const verifiedLegacyRequest = (request: RequestRecord): RequestRecord => {
  if (!pendingLegacy(request)) {
    return request;
  }
  const goals = goalsFromCell(request.episode_goals);
  const events = notificationEvents(request.episode_events);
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
export const verifyLegacyReply = async (
  message: Message,
  deps: ResolvedDependencies,
  context: TvContext,
  request: RequestRecord
) => {
  if (message.text?.trim() !== 'VERIFICATA') {
    await tvPrompt(
      deps,
      context,
      'Scrivi VERIFICATA soltanto dopo aver verificato l’intero ambito legacy riportato nel log.'
    );
    return true;
  }
  if (request.legacy_verification !== 'verified') {
    const changed = { ...request, legacy_verification: 'verified' as const };
    const goals = goalsFromCell(request.episode_goals);
    changed.status = aggregateGoalStatus(changed, goals);
    const events = notificationEvents(request.episode_events);
    for (const user of requesterIds(request.users)) {
      events.push({
        ...notification(
          goals.find((goal) => goal.user === user)?.chat ?? Number(user),
          `L’ambito della richiesta precedente è stato verificato. Le nuove richieste episodiche restano valutate separatamente.\n${formatItalianImdbUrl(request.id)}${isClosed(changed) ? '\nPuoi sostenere il servizio con /dona.' : ''}`,
          user
        ),
        completion: isClosed(changed),
      });
    }
    Object.assign(changed, {
      episode_events: validateCell(JSON.stringify(events)),
      delivery_status: 'pending',
      delivery_attempts: 0,
      delivery_next_retry_at: '',
    });
    await deps.store.updateRequest(request, {
      legacy_verification: changed.legacy_verification,
      status: changed.status,
      episode_events: changed.episode_events,
      delivery_status: 'pending',
      delivery_attempts: 0,
      delivery_next_retry_at: '',
    });
    if (isClosed(changed)) {
      await refreshClosedTvLog(deps, changed);
    } else {
      await tryDeliverRequestLog(changed, deps);
    }
    await deliverGoalEvents(deps, changed);
  }
  context.consumed = true;
  await saveTvState(deps, 'series_request_batches', context);
  await deps.api.sendMessage(
    message.chat.id,
    'Ambito legacy verificato. Gli obiettivi episodici sono valutati separatamente.'
  );
  return true;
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
  const events = notificationEvents(request.episode_events);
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
