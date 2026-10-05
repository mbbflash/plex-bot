import { verifyLegacyReply, declinedLegacyRequest } from '../tv-legacy-verification';
import { type RequestRecord, isClosed } from '../../domain/request';
import type { HandlerDependencies, ResolvedDependencies } from '../types';
import type { Message, CallbackQuery } from 'grammy/types';
import { extractImdbId } from '../../domain/imdb-identity';
import { episodeList, goalsFromCell, parseEpisodes } from '../../domain/episode-goals';
import { plexCheckOptions } from '../../domain/plex-availability';
import { withRequestAction, requestActions } from '../../domain/request-actions';
import { withDefaultDependencies } from '../dependencies';
import { storedLogText } from '../request-log-delivery';
import { adminKeyboard } from '../admin-actions';
import {
  createTvContext,
  ownedTvContext,
  replyTvToken,
  saveTvState,
  tvButton,
  tvPrompt,
} from '../tv-common';
import { deliverGoalEvents, persistGoalProgress, reconcileTvRequest } from '../tv-progress';
export const handleTvAdminCallback = async (
  query: CallbackQuery,
  handlerDependencies: HandlerDependencies
): Promise<boolean> => {
  const deps = withDefaultDependencies(handlerDependencies);
  const match = query.data?.match(
    /^tg:([\da-f-]{36}):(check|pick|pause|deny|legacy|\d+)(?::(\d+))?$/
  );
  if (!match || !query.message || query.message.chat.id !== Number(deps.logChannel)) {
    return false;
  }
  await deps.api.answerCallbackQuery(query.id);
  const request = await deps.store.getRow({
    request_id: match[1],
  });
  if (
    !request?.episode_goals ||
    isClosed(request) ||
    request.chat_id !== String(query.message.chat.id) ||
    request.msg_id !== String(query.message.message_id)
  ) {
    return true;
  }
  if (!deps.tvFlowEnabled) {
    await deps.api.sendMessage(
      deps.logChannel,
      'Pratica episodica in sola lettura: riattiva il flusso v2 per gestirla.'
    );
    return true;
  }
  if (match[2] === 'check') {
    const availability = await deps.plex.find(
      extractImdbId(request.id)!,
      'series',
      plexCheckOptions(deps.metadata, extractImdbId(request.id)!, 'series', {
        skipRecent: true,
      })
    );
    const changed = await reconcileTvRequest(deps, request, availability);
    await deliverGoalEvents(deps, changed);
    if (!isClosed(changed)) {
      await deps.api.editMessageText(
        query.message.chat.id,
        query.message.message_id,
        `${storedLogText(changed)}\nAudio italiano: richiede attestazione.`,
        adminKeyboard(changed)
      );
    }
  } else if (match[2] === 'pause' || match[2] === 'deny') {
    if (requestActions(request.action_ids).includes(query.id)) {
      return true;
    }
    const target = match[2] === 'deny' ? declinedLegacyRequest(request) : request;
    const changed = await persistGoalProgress(deps, target, (goal) => {
      if (goal.status !== 'satisfied' && goal.status !== 'denied') {
        goal.status = match[2] === 'pause' ? 'paused' : 'denied';
      }
    });
    await deps.store.updateRequest(changed, {
      action_ids: withRequestAction(changed.action_ids, query.id),
    });
    await deliverGoalEvents(deps, changed);
  } else if (match[2] === 'pick') {
    await pickGoalPanel(deps, query, request, match);
  } else {
    await attestGoalPanel(deps, query, request, match);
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
  if (!deps.tvFlowEnabled || context.consumed) {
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
const pickGoalPanel = async (
  deps: ResolvedDependencies,
  query: CallbackQuery,
  request: RequestRecord,
  match: RegExpMatchArray
) => {
  if (!query.message) {
    return true;
  }
  const goals = goalsFromCell(request.episode_goals),
    page = Number(match[3] ?? 0);
  const rows = goals
    .slice(page * 5, page * 5 + 5)
    .map((goal, offset) => [
      tvButton(
        `${goal.user} · ${episodeList(goal.episodes).slice(0, 80)} · ${goal.language}`,
        `tg:${request.request_id}:${page * 5 + offset}`
      ),
    ]);
  if (
    request.legacy_verification === 'pending' ||
    (request.season_intents && request.legacy_verification !== 'verified')
  ) {
    rows.push([tvButton('ATTESTA AMBITO LEGACY', `tg:${request.request_id}:legacy`)]);
  }
  if (page > 0) {
    rows.push([tvButton('◀', `tg:${request.request_id}:pick:${page - 1}`)]);
  }
  if (page * 5 + 5 < goals.length) {
    rows.push([tvButton('▶', `tg:${request.request_id}:pick:${page + 1}`)]);
  }
  await deps.api.editMessageText(
    query.message.chat.id,
    query.message.message_id,
    `${storedLogText(request)}\nScegli l’obiettivo da verificare, poi indica gli episodi soddisfatti.`,
    {
      reply_markup: {
        inline_keyboard: rows,
      },
    }
  );
};
const attestGoalPanel = async (
  deps: ResolvedDependencies,
  query: CallbackQuery,
  request: RequestRecord,
  match: RegExpMatchArray
) => {
  if (!query.message) {
    return true;
  }
  const goalIndex = match[2] === 'legacy' ? -1 : Number(match[2]),
    goal = goalsFromCell(request.episode_goals)[goalIndex];
  if (goalIndex !== -1 && (!goal || goal.status === 'satisfied' || goal.status === 'denied')) {
    return true;
  }
  const context = createTvContext(query.from.id, {
    chat: query.message.chat.id,
    imdb: extractImdbId(request.id)!,
    season: request.season ?? 0,
    mode: 'admin-attest',
  });
  Object.assign(context, {
    requestId: request.request_id,
    adminMessageId: query.message.message_id,
    goalIndex,
  });
  context.goals =
    goalIndex === -1
      ? []
      : [
          {
            season: context.season,
            goal,
          },
        ];
  await tvPrompt(
    deps,
    context,
    goalIndex === -1
      ? 'Verifica l’intero ambito della richiesta legacy precedente, come riportato nel log. Scrivi VERIFICATA soltanto quando è soddisfatto. Gli obiettivi episodici nuovi restano distinti.'
      : `Attesta gli episodi soddisfatti per ${goal.user}. Episodi richiesti: ${episodeList(goal.episodes)}. Requisito audio: ${goal.language === 'it' ? 'italiano' : 'qualsiasi'}.\nScrivi gli episodi (7 oppure 7-8). Per una richiesta generica scrivi VERIFICATA. Questa attestazione conferma che hai verificato anche i requisiti indicati.`
  );
};
