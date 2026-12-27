import { declinedLegacyRequest } from '../tv-legacy-verification';
import { isClosed, type RequestRecord } from '../../domain/request';
import type { HandlerDependencies, ResolvedDependencies } from '../types';
import type { CallbackQuery } from 'grammy/types';
import { withRequestAction, requestActions } from '../../domain/request-actions';
import { withDefaultDependencies } from '../dependencies';
import { ALREADY_CLOSED, CHANGED, declineQuestion, isSameRequest, TOLD } from '../decline';
import { isCallbackAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { handleAdminConfirmation } from '../tv-admin-confirmation';
import { beginAdminConfirmation, pickAdminGoal } from '../tv-admin-panels';
import { editAdminPanel, showAdminCard } from '../tv-admin-view';
import { checkAdminPlex } from '../tv-admin-plex';
import { deliverGoalEvents, persistGoalProgress } from '../tv-progress';

/** Mette in pausa o rifiuta ciò che è ancora aperto; il rifiuto solo dopo la conferma. */
const setAside = async (
  deps: ResolvedDependencies,
  query: CallbackQuery,
  request: RequestRecord,
  { action, scope }: { action: 'pause' | 'deny'; scope?: string }
): Promise<void> => {
  const answer = (text?: string) => acknowledgeCallback(deps.api, query.id, text);
  if (requestActions(request.action_ids).includes(query.id)) {
    await answer();
    return;
  }
  if (action === 'deny' && !scope) {
    await answer();
    const { card, keyboard } = declineQuestion(request);
    await editAdminPanel(deps, request, card, keyboard);
    return;
  }
  if (action === 'deny' && !isSameRequest(request, scope)) {
    await answer(CHANGED);
    await showAdminCard(deps, request);
    return;
  }
  const target = action === 'deny' ? declinedLegacyRequest(request) : request;
  const changed = await persistGoalProgress(deps, target, (goal) => {
    if (goal.status !== 'satisfied' && goal.status !== 'denied') {
      goal.status = action === 'pause' ? 'paused' : 'denied';
    }
  });
  await answer(changed === request ? 'Era già in attesa.' : TOLD);
  await deps.store.updateRequest(changed, {
    action_ids: withRequestAction(changed.action_ids, query.id),
  });
  await deliverGoalEvents(deps, changed);
};

export const handleTvAdminCallback = async (
  query: CallbackQuery,
  handlerDependencies: HandlerDependencies
): Promise<boolean> => {
  const deps = withDefaultDependencies(handlerDependencies);
  if (await handleAdminConfirmation(query, deps)) {
    return true;
  }
  const match = query.data?.match(
    /^tg:([\da-f-]{36}):(all|back|check|pick|pause|deny|legacy|\d+)(?::([\da-f]+))?$/
  );
  if (!match || !query.message || query.message.chat.id !== Number(deps.logChannel)) {
    return false;
  }
  const answer = (text?: string) => acknowledgeCallback(deps.api, query.id, text);
  if (!(await isCallbackAdministrator(deps.api, query))) {
    await rejectNonAdministrator(deps.api, query.id);
    return true;
  }
  const request = await deps.store.getRow({
    request_id: match[1],
  });
  if (
    !request?.episode_goals ||
    request.chat_id !== String(query.message.chat.id) ||
    request.msg_id !== String(query.message.message_id)
  ) {
    await answer();
    return true;
  }
  if (isClosed(request)) {
    await answer(ALREADY_CLOSED);
    return true;
  }
  if (match[2] === 'pause' || match[2] === 'deny') {
    await setAside(deps, query, request, { action: match[2], scope: match[3] });
    return true;
  }
  await answer();
  if (match[2] === 'check') {
    await checkAdminPlex(deps, request);
  } else if (match[2] === 'back') {
    await showAdminCard(deps, request);
  } else if (match[2] === 'pick') {
    await pickAdminGoal(deps, request, Number(match[3] ?? 0) || 0);
  } else {
    await beginAdminConfirmation(deps, query, request, match[2]);
  }
  return true;
};
