import type { CallbackQuery } from 'grammy/types';
import { randomUUID } from 'node:crypto';
import { requestNotificationEvents } from '../../domain/request-notifications';
import { legacyStatusEvents, deliverLegacyRequestEffects } from '../request-notifications';
import { isClosed, sameSeason, RequestRecord, RequestStatus } from '../../domain/request';
import { extractImdbId } from '../../domain/imdb-identity';
import { requestActions, withRequestAction } from '../../domain/request-actions';
import { parseAdminAction, type AdminAction } from '../admin-actions';
import { isCallbackAdministrator } from '../admin-access';
import { rejectNonAdministrator } from '../callback-feedback';
import { requestKeyFromLog } from '../log-message';
import { requestNotices } from '../ask/notices';
import type { HandlerDependencies } from '../types';

type LogChannelDependencies = Pick<
  HandlerDependencies,
  'api' | 'store' | 'donationUrl' | 'simpleFlow'
>;

const statusTransitions = { stall: 'attesa', success: 'completata', deny: 'declinata' } as const;

const applyStatusChange = async (
  query: CallbackQuery,
  request: RequestRecord,
  dependencies: LogChannelDependencies & { action: AdminAction }
): Promise<void> => {
  const status: RequestStatus = statusTransitions[dependencies.action];
  if (request.status === status) {
    return;
  }
  const statusEvents = dependencies.simpleFlow ? requestNotices : legacyStatusEvents;
  const update: Partial<RequestRecord> = {
    request_id: request.request_id ?? randomUUID(),
    status,
    action_ids: withRequestAction(request.action_ids, query.id),
    episode_events: JSON.stringify([
      ...requestNotificationEvents(request.episode_events),
      ...statusEvents(request, dependencies.action, Boolean(dependencies.donationUrl)),
    ]),
    delivery_status: 'pending',
    delivery_attempts: 0,
    delivery_next_retry_at: '',
  };
  await dependencies.store.updateRequest(request, update);
  await deliverLegacyRequestEffects(dependencies, { ...request, ...update });
};

/** Pulsanti del pannello admin: aggiorna stato e messaggio di log, poi avvisa i richiedenti. */
export const handleLogChannelCallback = async (
  query: CallbackQuery,
  dependencies: LogChannelDependencies
): Promise<void> => {
  const message = query.message;
  const parsed = parseAdminAction(query.data ?? '');
  if (!parsed || !message || !('text' in message) || !message.text) {
    await dependencies.api.answerCallbackQuery(query.id);
    return;
  }
  if (!(await isCallbackAdministrator(dependencies.api, query))) {
    await rejectNonAdministrator(dependencies.api, query.id);
    return;
  }
  const requestKey = requestKeyFromLog(message.text);
  let request: RequestRecord | undefined;
  try {
    request = await dependencies.store.getRow(
      parsed.requestId
        ? { request_id: parsed.requestId }
        : { chat_id: String(message.chat.id), msg_id: String(message.message_id) }
    );
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'Ambiguous request identity') {
      throw error;
    }
  }
  const replay = request && requestActions(request.action_ids).includes(query.id);
  if (
    !request ||
    (isClosed(request) && !replay) ||
    request.chat_id !== String(message.chat.id) ||
    request.msg_id !== String(message.message_id) ||
    (!parsed.requestId &&
      (!requestKey ||
        extractImdbId(request.id) !== extractImdbId(requestKey.id) ||
        !sameSeason(request.season, requestKey.season)))
  ) {
    await dependencies.api.answerCallbackQuery(query.id, {
      text: 'Questo pulsante non è più valido. Rigenera il log con /resend.',
    });
    return;
  }
  await dependencies.api.answerCallbackQuery(query.id);
  if (request.episode_goals) {
    await dependencies.api.sendMessage(
      message.chat.id,
      'Questa richiesta contiene episodi o requisiti da confermare. Usa AGGIUNTO nel pannello aggiornato.'
    );
    return;
  }
  if (replay) {
    await deliverLegacyRequestEffects(dependencies, request);
    return;
  }
  await applyStatusChange(query, request, { ...dependencies, action: parsed.action });
};
