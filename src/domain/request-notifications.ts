import { isClosed, type RequestRecord } from './request';
import { validNotifications, type TvNotification } from './tv-state';

/** episode_events is the compatible event queue for both TV goals and legacy requests. */
export const requestNotificationEvents = (cell?: string): TvNotification[] => {
  const events: unknown = cell ? JSON.parse(cell) : [];
  if (!validNotifications(events)) {
    throw new Error('Invalid notification events');
  }
  return events;
};

export const legacyRecoveryPending = (request: RequestRecord, now = Infinity): boolean => {
  if (request.episode_goals || !request.episode_events) {
    return false;
  }
  return (
    requestNotificationEvents(request.episode_events).some(
      (event) => !event.delivered && !event.failed && event.retryAt <= now
    ) ||
    (isClosed(request) &&
      !!request.delivery_status &&
      !['delivered', 'failed'].includes(request.delivery_status) &&
      (!request.delivery_next_retry_at || Date.parse(request.delivery_next_retry_at) <= now))
  );
};
