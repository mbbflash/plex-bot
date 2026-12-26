import type { CallbackQuery, Message } from 'grammy/types';
import type { Period } from '../../domain/viewing-stats';
import { isAdminChatMessage, isBotAdministrator, isForAnotherBot } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import type { Statistics } from '../statistics/statistics';
import type { StatisticsView } from '../statistics/texts';
import { isMessageNotModified } from '../telegram-messages';
import type { TelegramApi } from '../types';

interface StatisticsDependencies {
  api: TelegramApi;
  logChannel: string;
  /** Assente quando Plex non è configurato. */
  statistics?: Statistics;
}

/** Dicono quanto guarda ogni persona: rispondono solo nel canale di chi gestisce il bot. */
export const handleStatisticsCommand = async (
  message: Message,
  deps: StatisticsDependencies
): Promise<boolean> => {
  const match = message.text?.match(/^\/statistiche(?:@(\w+))?\s*$/i);
  if (!match) {
    return false;
  }
  if (!(await isAdminChatMessage(message, deps)) || (await isForAnotherBot(deps.api, match[1]))) {
    return true;
  }
  if (deps.statistics) {
    await deps.statistics.open();
  } else {
    await deps.api.sendMessage(message.chat.id, 'Le statistiche hanno bisogno di Plex.');
  }
  return true;
};

export const handleStatisticsCallback = async (
  query: CallbackQuery,
  deps: StatisticsDependencies
): Promise<boolean> => {
  const [, view, period] = query.data?.match(/^st:([htpadf]):([wmy])$/) ?? [];
  if (!view || !query.message) {
    return false;
  }
  const { api, logChannel, statistics } = deps;
  const { chat, message_id: messageId } = query.message;
  if (String(chat.id) !== logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(api, query.id);
    return true;
  }
  if (!statistics?.ready) {
    await api.answerCallbackQuery(query.id, {
      text: 'I dati non ci sono più. Scrivi /statistiche.',
      show_alert: true,
    });
    return true;
  }
  await acknowledgeCallback(api, query.id);
  if (view === 'f') {
    await statistics.sendLists();
    return true;
  }
  const { text, options } = await statistics.screen(
    view as Exclude<StatisticsView, 'f'>,
    period as Period
  );
  try {
    await api.editMessageText(chat.id, messageId, text, options);
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
  return true;
};
