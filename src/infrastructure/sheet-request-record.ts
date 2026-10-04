import { normalizeSeason, RequestRecord } from '../domain/request';

export const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const normalized = String(value).trim();
  return normalized || undefined;
};

const requestStatus = (value: unknown): RequestRecord['status'] =>
  value === '' || value === 'attesa' || value === 'completata' || value === 'declinata'
    ? value
    : undefined;

export const toRequestRecord = (value: Record<string, unknown>): RequestRecord => {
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
