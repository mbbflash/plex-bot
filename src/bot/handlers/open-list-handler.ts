import type { CallbackQuery, Message } from 'grammy/types';
import type { ContentIssue } from '../../domain/tv-state';
import { isAdminChatMessage, isBotAdministrator, isForAnotherBot } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { startButton } from '../new-episodes';
import { openList } from '../open-list';
import { sagasButton } from '../sagas-view';
import { isMessageNotModified } from '../telegram-messages';
import type { HandlerDependencies } from '../types';

const currentList = async ({ store, newEpisodes, sagas }: HandlerDependencies, page?: number) => {
  const issues = (await store.listTvState?.('content_issues')) ?? [];
  const list = openList(
    (await store.getOpenRequests?.()) ?? [],
    issues.filter((item): item is ContentIssue => item.kind === 'issue'),
    page
  );
  if (newEpisodes) {
    list.reply_markup.inline_keyboard.push([startButton('🔎 Cerca episodi nuovi', 'new')]);
  }
  if (sagas) {
    list.reply_markup.inline_keyboard.push([sagasButton('🧩 Seguiti e spin-off', 'new')]);
  }
  return list;
};

/** `/aperte` vale solo nel canale di chi gestisce il bot. */
export const handleOpenListCommand = async (
  message: Message,
  deps: HandlerDependencies
): Promise<boolean> => {
  const match = message.text?.match(/^\/aperte(?:@(\w+))?\s*$/i);
  if (!match) {
    return false;
  }
  if ((await isAdminChatMessage(message, deps)) && !(await isForAnotherBot(deps.api, match[1]))) {
    const { text, ...options } = await currentList(deps);
    await deps.api.sendMessage(message.chat.id, text, options);
  }
  return true;
};

export const handleOpenListCallback = async (
  query: CallbackQuery,
  deps: HandlerDependencies
): Promise<boolean> => {
  const page = query.data?.match(/^ap:(\d{1,3})$/)?.[1];
  if (!page || !query.message) {
    return false;
  }
  const { chat, message_id: messageId } = query.message;
  if (String(chat.id) !== deps.logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(deps.api, query.id);
    return true;
  }
  const { text, ...options } = await currentList(deps, Number(page));
  try {
    await deps.api.editMessageText(chat.id, messageId, text, options);
    await acknowledgeCallback(deps.api, query.id);
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
    await acknowledgeCallback(deps.api, query.id, 'Non è cambiato nulla.');
  }
  return true;
};
