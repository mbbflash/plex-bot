import type { CallbackQuery } from 'grammy/types';
import type { ContentType } from '../../domain/content-type';
import { withDefaultDependencies } from '../dependencies';
import * as template from '../templates';
import { searchQuestion, startMenuOptions, startSelection } from '../start-menu';
import { clearInlineKeyboard } from '../telegram-messages';
import type { HandlerDependencies } from '../types';
import { explainLimits } from '../user-limits';
import { handleLogChannelCallback } from './log-channel-handler';
import { handleRequestHistoryCallback } from './request-history-handler';
import { parseRequestData, submitRequest } from './request-submission';
import { handleSeriesNavigation } from './series-navigation';
import { handleSeasonIntent } from './season-intent-handler';
import { handleRecoveryPanelCallback } from './recovery-panel-handler';
import { handleTvCallback } from './tv-flow-handler';
import { handleTvAdminCallback } from './tv-admin-handler';
import { handleTvIssueAdmin } from '../tv-issues';
import { handleAskCallback } from '../ask';
import { acknowledgeCallback, withCallbackFeedback } from '../callback-feedback';

/** Tipo del contenuto che l'utente ha rifiutato come primo risultato IMDb. */
const retryTypes: Record<string, ContentType> = {
  'retry series': 'series',
  'retry movie': 'movie',
};

/**
 * Router delle callback: risponde subito a Telegram, poi passa l'azione al primo flusso che la
 * riconosce. Le callback del canale di log sono soltanto azioni amministrative.
 */
export const createCallbackQueryHandler = (handlerDependencies: HandlerDependencies) => {
  const dependencies = withDefaultDependencies(handlerDependencies);
  const { api } = dependencies;

  const handle = async (query: CallbackQuery): Promise<void> => {
    const message = query.message;
    const action = query.data;
    if (await handleRecoveryPanelCallback(query, dependencies)) {
      return;
    }
    if (message?.chat.id === Number(dependencies.logChannel) && action) {
      if (
        (await handleTvAdminCallback(query, dependencies)) ||
        (await handleTvIssueAdmin(query, dependencies))
      ) {
        return;
      }
      await handleLogChannelCallback(query, dependencies);
      return;
    }
    await acknowledgeCallback(api, query.id);
    if (!message || !action) {
      return;
    }
    const chatId = message.chat.id;
    if (await handleAskCallback(query, dependencies)) {
      return;
    }
    if (await handleTvCallback(query, dependencies)) {
      return;
    }
    if (await handleRequestHistoryCallback(query, dependencies)) {
      return;
    }
    if (action === 'start:new') {
      await api.sendMessage(chatId, template.start, startMenuOptions());
      return;
    }
    const selectedType = startSelection(action);
    if (selectedType) {
      await clearInlineKeyboard(api, chatId, message.message_id);
      await api.sendMessage(chatId, searchQuestion(selectedType), {
        reply_markup: { force_reply: true },
      });
      return;
    }
    const retryType = retryTypes[action];
    if (retryType) {
      await clearInlineKeyboard(api, chatId, message.message_id);
      await api.sendMessage(
        chatId,
        template.retryPrompt(
          'Oops! Devo essermi sbagliato 🤔.\n\n',
          template.contentSubject[retryType]
        ),
        { reply_markup: { force_reply: true } }
      );
      return;
    }
    if (await handleSeriesNavigation(message, action, dependencies)) {
      return;
    }
    if (await handleSeasonIntent(query, dependencies)) {
      return;
    }
    const requestData = parseRequestData(query);
    if (requestData) {
      await submitRequest(query, requestData, dependencies);
    }
  };
  return withCallbackFeedback(
    api,
    explainLimits(api, (query: CallbackQuery) => query.message?.chat.id, handle)
  );
};
