import { requesterIds, type RequestRecord } from '../domain/request';
import { validateCell } from '../domain/request-actions';
import { formatSeason } from '../domain/episode-code';
import { requestNotificationEvents } from '../domain/request-notifications';
import { notification, deliverNotificationEvents } from './tv-notifications';
import { refreshRequestPanel } from './tv-progress-log';
import * as template from './templates';
import type { HandlerDependencies } from './types';
import type { AdminAction } from './admin-actions';

export const legacyStatusEvents = (request: RequestRecord, action: AdminAction) => {
  const builder = { stall: template.stall, success: template.success, deny: template.deny }[action];
  const text = builder(
    request.id,
    request.season === undefined ? undefined : formatSeason(request.season)
  );
  return requesterIds(request.users).map((user) => ({
    ...notification(Number(user), text),
    parseMode: 'MarkdownV2' as const,
    completion: action === 'success',
  }));
};

/** Panel failure cannot discard notifications already committed with the status transition. */
export const deliverLegacyRequestEffects = async (
  dependencies: Pick<HandlerDependencies, 'api' | 'store'>,
  request: RequestRecord
) => {
  await refreshRequestPanel(dependencies, request);
  const events = requestNotificationEvents(request.episode_events);
  await deliverNotificationEvents(dependencies, {
    events,
    save: () =>
      dependencies.store.updateRequest(request, {
        episode_events: validateCell(JSON.stringify(events)),
      }),
  });
};
