import type { CallbackQuery } from 'grammy/types';
import { withDefaultDependencies } from '../dependencies';
import * as template from '../templates';
import { startMenuOptions } from '../start-menu';
import { isMessageNotModified } from '../telegram-messages';
import type { HandlerDependencies } from '../types';
import { buildRequestHistoryView } from '../request-history';
import { parseRequestHistoryAction } from '../request-history-view';

export const handleRequestHistoryCallback = async (
  query: CallbackQuery,
  handlerDependencies: HandlerDependencies
): Promise<boolean> => {
  const action = parseRequestHistoryAction(query.data);
  if (!action) {
    return false;
  }
  const message = query.message;
  if (!message || action.type === 'noop') {
    return true;
  }
  const dependencies = withDefaultDependencies(handlerDependencies);
  if (action.type === 'new') {
    await dependencies.api.editMessageText(
      message.chat.id,
      message.message_id,
      template.start,
      startMenuOptions()
    );
    return true;
  }
  const view = await buildRequestHistoryView(query.from.id, action, dependencies);
  try {
    await dependencies.api.editMessageText(message.chat.id, message.message_id, view.text, {
      reply_markup: view.replyMarkup,
      link_preview_options: { is_disabled: true },
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
  return true;
};
