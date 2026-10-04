import { isClosed, RequestRecord } from './request';

export const deliveryPending = (request: RequestRecord): boolean =>
  !isClosed(request) && request.delivery_status !== 'delivered';

export const deliveryDue = (request: RequestRecord, now: number): boolean =>
  deliveryPending(request) &&
  request.delivery_status !== 'failed' &&
  (!request.delivery_next_retry_at || Date.parse(request.delivery_next_retry_at) <= now);

export const deliveryRetryAt = (attempt: number, now: number): string =>
  new Date(now + 60_000 * 2 ** Math.min(Math.max(attempt - 1, 0), 3)).toISOString();
