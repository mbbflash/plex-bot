import type { CallbackQuery } from 'grammy/types';
import { isClosed, type RequestRecord } from '../domain/request';
import type { TvContext } from '../domain/tv-state';
import type { ResolvedDependencies } from './types';
import { ownedTvContext, saveTvState } from './tv-common';
import { adminScope, editAdminPanel, openGoal } from './tv-admin-view';
import { showAdminConfirmation } from './tv-admin-panels';
import { goalsFromCell, remainingEpisodes } from '../domain/episode-goals';
import { verifiedLegacyRequest } from './tv-legacy-verification';
import { persistGoalProgress, deliverGoalEvents } from './tv-progress';
import { adminKeyboard } from './admin-actions';
import { storedLogText } from './request-log-delivery';
import { isCallbackAdministrator } from './admin-access';
import { acknowledgeCallback } from './callback-feedback';
import { requestActions, withRequestAction } from '../domain/request-actions';

export const handleAdminConfirmation = async (query: CallbackQuery, deps: ResolvedDependencies) => {
  const match = query.data?.match(/^ta:([\da-f-]{36}):(confirm|back|page:\d+|toggle:\d+)$/);
  if (!match || !query.message || query.message.chat.id !== Number(deps.logChannel)) {
    return false;
  }
  await acknowledgeCallback(deps.api, query.id);
  if (!(await isCallbackAdministrator(deps.api, query))) {
    return true;
  }
  const context = await ownedTvContext(deps, match[1], query.from.id, query.message.chat.id);
  if (
    !context?.adminAction ||
    context.mode !== 'admin-attest' ||
    context.consumed ||
    !deps.tvFlowEnabled
  ) {
    return true;
  }
  const request = await deps.store.getRow({ request_id: context.requestId });
  if (
    !request?.episode_goals ||
    isClosed(request) ||
    request.chat_id !== String(query.message.chat.id) ||
    request.msg_id !== String(query.message.message_id) ||
    request.msg_id !== String(context.adminMessageId)
  ) {
    return true;
  }
  const restore = (notice = '') =>
    editAdminPanel(
      deps,
      request,
      `${storedLogText(request)}${notice}`,
      adminKeyboard(request).reply_markup.inline_keyboard
    );
  if (match[2] === 'back' || context.adminScope !== adminScope(request)) {
    context.consumed = true;
    await saveTvState(deps, 'series_request_batches', context);
    await restore(
      match[2] === 'back'
        ? ''
        : '\n\nLa richiesta è cambiata. Rileggi i dettagli e premi nuovamente Aggiunto.'
    );
    return true;
  }
  if (match[2] === 'confirm') {
    await confirmAdminProgress(deps, request, context);
  } else {
    const page = await updateAdminSelection(deps, context, { action: match[2], id: query.id });
    if (page !== undefined) {
      await showAdminConfirmation(deps, request, context, page);
    }
  }
  return true;
};

const updateAdminSelection = async (
  deps: ResolvedDependencies,
  context: TvContext,
  { action, id }: { action: string; id: string }
) => {
  if (context.adminAction !== 'partial' || context.goals[0]?.goal.generic) {
    return;
  }
  const remaining = remainingEpisodes(context.goals[0].goal);
  const value = Number(action.split(':')[1]);
  if (action.startsWith('toggle:')) {
    if (!remaining.includes(value)) {
      return;
    }
    const selection = context.selectedEpisodes!;
    if (!requestActions(context.adminActions).includes(id)) {
      context.selectedEpisodes = selection.includes(value)
        ? selection.filter((n) => n !== value)
        : [...selection, value].toSorted((a, b) => a - b);
      context.adminActions = withRequestAction(context.adminActions, id);
      await saveTvState(deps, 'series_request_batches', context);
    }
  }
  return action.startsWith('page:') ? value : Math.floor(remaining.indexOf(value) / 12);
};

const confirmAdminProgress = async (
  deps: ResolvedDependencies,
  request: RequestRecord,
  context: TvContext
) => {
  const goal = goalsFromCell(request.episode_goals)[context.goalIndex!];
  if (
    context.adminAction === 'partial' &&
    (!goal ||
      !openGoal(goal) ||
      (!goal.generic &&
        (!context.selectedEpisodes?.length ||
          context.selectedEpisodes.some((n) => !remainingEpisodes(goal).includes(n)))))
  ) {
    return;
  }
  const target = context.adminAction === 'partial' ? request : verifiedLegacyRequest(request);
  const changed = await persistGoalProgress(
    deps,
    target,
    (item, index) => {
      if (
        !openGoal(item) ||
        context.adminAction === 'legacy' ||
        (context.adminAction === 'partial' && index !== context.goalIndex)
      ) {
        return;
      }
      item.satisfied = [
        ...new Set([
          ...item.satisfied,
          ...(context.adminAction === 'all' ? item.episodes : context.selectedEpisodes!),
        ]),
      ].toSorted((a, b) => a - b);
      item.status = item.generic || context.adminAction === 'all' ? 'satisfied' : 'active';
    },
    { force: target !== request }
  );
  context.consumed = true;
  await saveTvState(deps, 'series_request_batches', context);
  await deliverGoalEvents(deps, changed);
  if (!isClosed(changed)) {
    await editAdminPanel(
      deps,
      changed,
      `${storedLogText(changed)}\n\nAggiunta registrata. Le parti ancora richieste restano aperte.`,
      adminKeyboard(changed).reply_markup.inline_keyboard
    );
  }
};
