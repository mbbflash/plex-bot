import { isClosed, type RequestRecord } from '../domain/request';
import type { ResolvedDependencies } from './types';
import { storedLogText } from './request-log-view';
import { isMessageNotModified } from './telegram-messages';
import { deliveryRetryAt } from '../domain/request-delivery';
import { adminKeyboard } from './admin-actions';
/** Reconcile a closed canonical panel without creating a second log. */
export const refreshRequestPanel = async (
  deps: Pick<ResolvedDependencies, 'api' | 'store'>,
  request: RequestRecord
) => {
  if (request.delivery_status === 'delivered' || request.delivery_status === 'failed') {
    return request;
  }
  if (request.delivery_next_retry_at && Date.parse(request.delivery_next_retry_at) > Date.now()) {
    return request;
  }
  const attempts = request.delivery_attempts ?? 0;
  if (attempts >= 5) {
    await deps.store.updateRequest(request, { delivery_status: 'failed' });
    return { ...request, delivery_status: 'failed' as const };
  }
  const attempt = {
    delivery_attempts: attempts + 1,
    delivery_next_retry_at: deliveryRetryAt(attempts + 1, Date.now()),
  };
  await deps.store.updateRequest(request, attempt);
  const changed = { ...request, ...attempt };
  try {
    if (request.chat_id && request.msg_id) {
      await deps.api.editMessageText(
        request.chat_id,
        Number(request.msg_id),
        storedLogText(request),
        {
          ...(isClosed(request)
            ? { reply_markup: { inline_keyboard: [] } }
            : adminKeyboard(request)),
          link_preview_options: { is_disabled: true },
        }
      );
    }
  } catch (error) {
    if (!isMessageNotModified(error)) {
      return changed;
    }
  }
  await deps.store.updateRequest(changed, {
    delivery_status: 'delivered',
    delivery_attempts: 0,
    delivery_next_retry_at: '',
  });
  return {
    ...changed,
    delivery_status: 'delivered' as const,
    delivery_attempts: 0,
    delivery_next_retry_at: '',
  };
};

export const refreshClosedTvLog = refreshRequestPanel;
