import type { CallbackQuery } from 'grammy/types';
import { formatSeason } from '../../domain/episode-code';
import {
  isClosed,
  sameSeason,
  requesterIds,
  RequestRecord,
  RequestStatus,
} from '../../domain/request';
import { extractImdbId } from '../../domain/imdb-identity';
import { requestActions, withRequestAction } from '../../domain/request-actions';
import { adminKeyboard, parseAdminAction, type AdminAction } from '../admin-actions';
import { requestKeyFromLog } from '../log-message';
import * as template from '../templates';
import type { HandlerDependencies } from '../types';

type LogChannelDependencies = Pick<HandlerDependencies, 'api' | 'store'>;

interface StatusTransition {
  status: RequestStatus;
  label: string;
}

const statusTransitions: Record<string, StatusTransition> = {
  stall: { status: 'attesa', label: '⏸ In attesa' },
  success: { status: 'completata', label: '✅ completata' },
  deny: { status: 'declinata', label: '❌ declinata' },
};

const applyStatusChange = async (
  query: CallbackQuery,
  request: RequestRecord,
  currentText: string,
  dependencies: LogChannelDependencies & { action: AdminAction }
): Promise<boolean> => {
  const transition = statusTransitions[dependencies.action];
  const message = query.message;
  if (
    !transition ||
    !message ||
    request.status === transition.status ||
    requestActions(request.action_ids).includes(query.id)
  ) {
    return false;
  }
  const updated = currentText.replace(/📨 nuova|⏸ in attesa/gi, transition.label);
  const options =
    transition.status === 'attesa'
      ? adminKeyboard(request)
      : { reply_markup: { inline_keyboard: [] } };
  await dependencies.store.updateRequest(request, {
    status: transition.status,
    action_ids: withRequestAction(request.action_ids, query.id),
  });
  await dependencies.api.editMessageText(message.chat.id, message.message_id, updated, options);
  return true;
};

const notifyRequesters = async (
  action: string | undefined,
  request: RequestRecord,
  dependencies: LogChannelDependencies
): Promise<void> => {
  const messageBuilders: Record<string, (id: string, seasonCode?: string) => string> = {
    stall: template.stall,
    deny: template.deny,
  };
  const seasonCode = request.season === undefined ? undefined : formatSeason(request.season);
  const message = (messageBuilders[action ?? ''] ?? template.success)(request.id, seasonCode);
  // Solo il completamento invita a ripartire: gli esiti negativi restano senza pulsante.
  const isCompletion = action !== 'stall' && action !== 'deny';
  const options = isCompletion
    ? { parse_mode: 'MarkdownV2' as const, ...template.newRequestKeyboard }
    : { parse_mode: 'MarkdownV2' as const };
  await Promise.all(
    requesterIds(request.users).map((userId) =>
      dependencies.api.sendMessage(Number(userId), message, options)
    )
  );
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
  if (
    !request ||
    isClosed(request) ||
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
      'Questa pratica contiene obiettivi episodici. Usa VERIFICA PLEX o ATTESTA OBIETTIVI nel pannello aggiornato.'
    );
    return;
  }
  if (
    await applyStatusChange(query, request, message.text, {
      ...dependencies,
      action: parsed.action,
    })
  ) {
    await notifyRequesters(parsed.action, request, dependencies);
  }
};
