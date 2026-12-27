import type { CallbackQuery } from 'grammy/types';
import { randomUUID } from 'node:crypto';
import { requestNotificationEvents } from '../../domain/request-notifications';
import { legacyStatusEvents, deliverLegacyRequestEffects } from '../request-notifications';
import { isClosed, sameSeason, RequestRecord } from '../../domain/request';
import { extractImdbId } from '../../domain/imdb-identity';
import { requestActions, withRequestAction } from '../../domain/request-actions';
import { parseAdminAction, type AdminAction } from '../admin-actions';
import { isCallbackAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { ALREADY_CLOSED, CHANGED, declineQuestion, isSameRequest, TOLD } from '../decline';
import { editAdminPanel, showAdminCard } from '../tv-admin-view';
import { requestKeyFromLog } from '../log-message';
import { requestNotices } from '../ask/notices';
import type { HandlerDependencies } from '../types';

type LogChannelDependencies = Pick<
  HandlerDependencies,
  'api' | 'store' | 'donationUrl' | 'simpleFlow'
>;

const statusTransitions = { stall: 'attesa', success: 'completata', deny: 'declinata' } as const;

/** Salva l'esito e gli avvisi per chi ha chiesto, da mandare con `deliverLegacyRequestEffects`. */
export const saveOutcome = async (
  { store, simpleFlow, donationUrl }: LogChannelDependencies,
  request: RequestRecord,
  action: AdminAction,
  pressed?: string
): Promise<RequestRecord> => {
  const statusEvents = simpleFlow ? requestNotices : legacyStatusEvents;
  const update: Partial<RequestRecord> = {
    request_id: request.request_id ?? randomUUID(),
    status: statusTransitions[action],
    action_ids: withRequestAction(request.action_ids, pressed),
    episode_events: JSON.stringify([
      ...requestNotificationEvents(request.episode_events),
      ...statusEvents(request, action, Boolean(donationUrl)),
    ]),
    delivery_status: 'pending',
    delivery_attempts: 0,
    delivery_next_retry_at: '',
  };
  await store.updateRequest(request, update);
  return { ...request, ...update };
};

const applyStatusChange = async (
  query: CallbackQuery,
  request: RequestRecord,
  dependencies: LogChannelDependencies & { action: AdminAction }
): Promise<void> => {
  if (request.status === statusTransitions[dependencies.action]) {
    await acknowledgeCallback(dependencies.api, query.id, 'Era già in attesa.');
    return;
  }
  const changed = await saveOutcome(dependencies, request, dependencies.action, query.id);
  await acknowledgeCallback(dependencies.api, query.id, TOLD);
  await deliverLegacyRequestEffects(dependencies, changed);
};

/** Una scheda vecchia può non avere il riferimento, e senza la conferma non saprebbe di chi è. */
const askDecline = async (
  dependencies: LogChannelDependencies,
  request: RequestRecord
): Promise<void> => {
  let known = request;
  if (!known.request_id) {
    const update = { request_id: randomUUID() };
    await dependencies.store.updateRequest(request, update);
    known = { ...request, ...update };
  }
  const { card, keyboard } = declineQuestion(known);
  await editAdminPanel(dependencies, known, card, keyboard);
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
  const answer = (text?: string) => acknowledgeCallback(dependencies.api, query.id, text);
  if (isClosed(request) && !replay) {
    await answer(ALREADY_CLOSED);
    return;
  }
  if (request.episode_goals) {
    await answer(CHANGED);
    await showAdminCard(dependencies, request);
    return;
  }
  if (replay) {
    await answer();
    await deliverLegacyRequestEffects(dependencies, request);
    return;
  }
  const { action, scope } = parsed;
  if (action === 'back') {
    await answer();
    await showAdminCard(dependencies, request);
  } else if (action === 'deny' && !scope) {
    await answer();
    await askDecline(dependencies, request);
  } else if (action === 'deny' && !isSameRequest(request, scope)) {
    await answer(CHANGED);
    await showAdminCard(dependencies, request);
  } else {
    await applyStatusChange(query, request, { ...dependencies, action });
  }
};
