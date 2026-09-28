import type { CallbackQuery } from 'grammy/types';
import { formatSeason } from '../../domain/episode-code';
import { requesterIds, RequestRecord, RequestStatus } from '../../domain/request';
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
  dependencies: LogChannelDependencies
): Promise<boolean> => {
  const transition = statusTransitions[query.data ?? ''];
  const message = query.message;
  if (!transition || !message || new RegExp(transition.label, 'i').test(currentText)) {
    return false;
  }
  const updated = currentText.replace(/📨 nuova|⏸ in attesa/gi, transition.label);
  const options = transition.status === 'attesa' ? template.keyboards.log : undefined;
  await dependencies.api.editMessageText(message.chat.id, message.message_id, updated, options);
  await dependencies.store.updateRequest(request, { status: transition.status });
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
  if (!message || !('text' in message) || !message.text) {
    return;
  }
  const requestKey = requestKeyFromLog(message.text);
  if (!requestKey) {
    return;
  }
  const request = await dependencies.store.getRow(requestKey);
  if (!request) {
    return;
  }
  if (await applyStatusChange(query, request, message.text, dependencies)) {
    await notifyRequesters(query.data, request, dependencies);
  }
};
