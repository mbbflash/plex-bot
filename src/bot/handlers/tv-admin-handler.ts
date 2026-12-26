import { verifyLegacyReply, declinedLegacyRequest } from '../tv-legacy-verification';
import { isClosed, type RequestRecord } from '../../domain/request';
import type { HandlerDependencies, ResolvedDependencies } from '../types';
import type { Message, CallbackQuery } from 'grammy/types';
import { goalsFromCell, parseEpisodes } from '../../domain/episode-goals';
import { withRequestAction, requestActions } from '../../domain/request-actions';
import { withDefaultDependencies } from '../dependencies';
import { ALREADY_CLOSED, CHANGED, declineQuestion, isSameRequest, TOLD } from '../decline';
import { requestCard } from '../request-log-view';
import { isCallbackAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { handleAdminConfirmation } from '../tv-admin-confirmation';
import { beginAdminConfirmation, pickAdminGoal } from '../tv-admin-panels';
import { editAdminPanel, showAdminCard } from '../tv-admin-view';
import { checkAdminPlex } from '../tv-admin-plex';
import { ownedTvContext, replyTvToken, saveTvState, tvPrompt } from '../tv-common';
import { deliverGoalEvents, persistGoalProgress } from '../tv-progress';

const showSuspended = (deps: ResolvedDependencies, request: RequestRecord) =>
  editAdminPanel(
    deps,
    request,
    requestCard(request, ['Gestione serie temporaneamente sospesa.']),
    []
  );

/** Mette in pausa o rifiuta ciò che è ancora aperto; il rifiuto solo dopo la conferma. */
const setAside = async (
  deps: ResolvedDependencies,
  query: CallbackQuery,
  request: RequestRecord,
  { action, scope }: { action: 'pause' | 'deny'; scope?: string }
): Promise<void> => {
  const answer = (text?: string) => acknowledgeCallback(deps.api, query.id, text);
  if (!deps.tvFlowEnabled) {
    await answer();
    await showSuspended(deps, request);
    return;
  }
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
  if (!deps.tvFlowEnabled) {
    await showSuspended(deps, request);
    return true;
  }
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
export const handleTvAdminReply = async (
  message: Message,
  deps: ResolvedDependencies
): Promise<boolean> => {
  if (!message.from || message.chat.id !== Number(deps.logChannel)) {
    return false;
  }
  const token = replyTvToken(message);
  if (!token) {
    return false;
  }
  const context = await ownedTvContext(deps, token, message.from.id, message.chat.id);
  if (context?.mode !== 'admin-attest') {
    return false;
  }
  if (!deps.tvFlowEnabled || context.consumed || context.adminAction) {
    return true;
  }
  const request = await deps.store.getRow({
    request_id: context.requestId,
  });
  if (
    !request?.episode_goals ||
    isClosed(request) ||
    request.msg_id !== String(context.adminMessageId) ||
    request.chat_id !== String(message.chat.id)
  ) {
    return true;
  }
  if (context.goalIndex === -1) {
    return verifyLegacyReply(message, deps, context, request);
  }
  const goal = goalsFromCell(request.episode_goals)[context.goalIndex!];
  const episodes = parseEpisodes(message.text ?? '');
  const generic = goal?.generic && message.text?.trim() === 'VERIFICATA';
  if (!goal || (!generic && (!episodes || episodes.some((n) => !goal.episodes.includes(n))))) {
    await tvPrompt(
      deps,
      context,
      'Input non valido. Indica solo episodi dell’obiettivo selezionato, oppure VERIFICATA per la richiesta generica.'
    );
    return true;
  }
  const changed = await persistGoalProgress(deps, request, (item, index) => {
    if (index !== context.goalIndex) {
      return;
    }
    item.satisfied = [...new Set([...item.satisfied, ...(episodes ?? [])])].toSorted(
      (a, b) => a - b
    );
    item.status = generic ? 'satisfied' : 'active';
  });
  context.consumed = true;
  await saveTvState(deps, 'series_request_batches', context);
  await deliverGoalEvents(deps, changed);
  await deps.api.sendMessage(
    message.chat.id,
    'Attestazione registrata per gli episodi e i requisiti selezionati.'
  );
  return true;
};
