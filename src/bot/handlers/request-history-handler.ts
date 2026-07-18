import type { CallbackQuery } from 'grammy/types';
import * as template from '../templates';
import { startMenuOptions } from '../start-menu';
import type { HandlerDependencies } from '../types';
import { buildRequestHistoryView } from '../request-history';
import { parseRequestHistoryAction } from '../request-history-view';

const editHistoryMessage = async (
  query: CallbackQuery,
  dependencies: HandlerDependencies,
  text: string,
  replyMarkup: Awaited<ReturnType<typeof buildRequestHistoryView>>['replyMarkup']
): Promise<void> => {
  const message = query.message!;
  try {
    await dependencies.api.editMessageText(message.chat.id, message.message_id, text, {
      reply_markup: replyMarkup,
      link_preview_options: { is_disabled: true },
    });
  } catch (error) {
    if (!/message is not modified/i.test(String(error))) {
      throw error;
    }
  }
};

export const handleRequestHistoryCallback = async (
  query: CallbackQuery,
  dependencies: HandlerDependencies
): Promise<boolean> => {
  const action = parseRequestHistoryAction(query.data);
  if (!action) {
    return false;
  }
  const message = query.message;
  if (!message || action.type === 'noop') {
    return true;
  }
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
  await editHistoryMessage(query, dependencies, view.text, view.replyMarkup);
  return true;
};
