import type { RequestRecord } from '../domain/request';
import { requestNotificationEvents } from '../domain/request-notifications';
import { deliverNotificationEvents } from './tv-notifications';
import { refreshRequestPanel } from './tv-progress-log';
import type { HandlerDependencies } from './types';

/** Panel failure cannot discard notifications already committed with the status transition. */
export const deliverLegacyRequestEffects = async (
  dependencies: Pick<HandlerDependencies, 'api' | 'store' | 'excluded'>,
  request: RequestRecord
) => {
  await refreshRequestPanel(dependencies, request);
  const events = requestNotificationEvents(request.episode_events);
  await deliverNotificationEvents(dependencies, {
    events,
    save: () =>
      dependencies.store.updateRequest(request, {
        episode_events: JSON.stringify(events),
      }),
  });
};
