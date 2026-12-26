import { randomUUID } from 'node:crypto';
import { deliveryPending, deliveryRetryAt } from '../domain/request-delivery';
import { isClosed, RequestRecord } from '../domain/request';
import { adminKeyboard } from './admin-actions';
import { requestCard } from './request-log-view';
import { clearInlineKeyboard, isMessageNotModified } from './telegram-messages';
import { deliveryMetric } from './delivery-metrics';
import type { HandlerDependencies } from './types';
import { deliverLegacyRequestEffects } from './request-notifications';

type Dependencies = Pick<HandlerDependencies, 'api' | 'store' | 'logChannel' | 'excluded'>;
interface Options {
  explicit?: boolean;
  replace?: boolean;
  now?: number;
}

const telegramDescription = (error: unknown): string =>
  error && typeof error === 'object' && 'description' in error ? String(error.description) : '';

const editKnownLog = async (request: RequestRecord, dependencies: Dependencies): Promise<void> => {
  const { text, ...options } = requestCard(request);
  try {
    await dependencies.api.editMessageText(request.chat_id!, Number(request.msg_id), text, {
      ...options,
      ...adminKeyboard(request),
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
};

const sendAndAssociate = async (
  request: RequestRecord,
  dependencies: Dependencies
): Promise<RequestRecord> => {
  const { text, ...options } = requestCard(request);
  const message = await dependencies.api.sendMessage(dependencies.logChannel, text, options);
  const reference = { chat_id: String(message.chat.id), msg_id: String(message.message_id) };
  await dependencies.store.updateRequest(request, reference);
  return { ...request, ...reference };
};

/** Called only inside the serialized update boundary; all bookkeeping is durable on the row. */
export const deliverRequestLog = async (
  source: RequestRecord,
  dependencies: Dependencies,
  options: Options = {}
): Promise<boolean> => {
  let request = await dependencies.store.getRow(
    source.request_id ? { request_id: source.request_id } : source
  );
  if (!request || isClosed(request)) {
    return false;
  }
  if (!request.request_id) {
    const requestId = randomUUID();
    await dependencies.store.updateRequest(request, { request_id: requestId });
    request = { ...request, request_id: requestId };
  }
  if (!deliveryPending(request) && !options.replace) {
    return true;
  }
  let attempts = request.delivery_attempts ?? 0;
  if (attempts >= 5 || request.delivery_status === 'failed') {
    if (!options.explicit) {
      if (request.delivery_status !== 'failed') {
        await dependencies.store.updateRequest(request, { delivery_status: 'failed' });
        deliveryMetric('Failed');
      }
      return false;
    }
    attempts = 0;
  }
  const now = options.now ?? Date.now();
  if (
    !options.explicit &&
    request.delivery_next_retry_at &&
    Date.parse(request.delivery_next_retry_at) > now
  ) {
    return false;
  }
  const bookkeeping = {
    delivery_status: 'sending' as const,
    delivery_attempts: attempts + 1,
    delivery_next_retry_at: deliveryRetryAt(attempts + 1, now),
  };
  await dependencies.store.updateRequest(request, bookkeeping);
  request = { ...request, ...bookkeeping };
  const prior = { ...request };
  try {
    if (options.replace || !request.chat_id || !request.msg_id) {
      request = await sendAndAssociate(request, dependencies);
      if (options.replace && prior.chat_id && prior.msg_id) {
        await clearInlineKeyboard(dependencies.api, Number(prior.chat_id), Number(prior.msg_id));
      }
    }
    await editKnownLog(request, dependencies);
    await dependencies.store.updateRequest(request, {
      delivery_status: 'delivered',
      delivery_attempts: 0,
      delivery_next_retry_at: '',
    });
    deliveryMetric('Delivered');
    return true;
  } catch (error) {
    const missing = /message to edit not found|message_id_invalid/i.test(
      telegramDescription(error)
    );
    const failed = attempts + 1 >= 5;
    await dependencies.store.updateRequest(request, {
      delivery_status: failed ? 'failed' : 'pending',
      ...(missing ? { chat_id: '', msg_id: '' } : {}),
    });
    deliveryMetric(failed ? 'Failed' : 'Pending');
    return false;
  }
};

export const tryDeliverRequestLog = async (
  request: RequestRecord,
  dependencies: Dependencies,
  options: Options = {}
): Promise<boolean> => {
  try {
    return await deliverRequestLog(request, dependencies, options);
  } catch {
    deliveryMetric('RecoveryError');
    return false;
  }
};

export const recoverRequestLogs = async (
  dependencies: Dependencies,
  now = Date.now()
): Promise<void> => {
  try {
    if (!dependencies.store.getRecoverableRequests) {
      throw new Error('Recovery store is unavailable');
    }
    for (const request of await dependencies.store.getRecoverableRequests(now)) {
      await deliverRequestLog(request, dependencies, { now });
    }
    for (const request of (await dependencies.store.getNotificationRequests?.(now)) ?? []) {
      await deliverLegacyRequestEffects(dependencies, request);
    }
  } catch (error) {
    deliveryMetric('RecoveryError');
    throw error;
  }
};
