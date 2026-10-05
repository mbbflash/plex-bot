import type { ResolvedDependencies } from '../types';
import type { CallbackQuery } from 'grammy/types';
import { saveTvState, tvStates } from '../tv-common';
import { showTvFollows } from '../tv-follow';
import { showTvIssues } from '../tv-issues';
export const handleTvManagement = async (query: CallbackQuery, deps: ResolvedDependencies) => {
  if (!query.message) {
    return false;
  }
  const chat = query.message.chat.id,
    user = query.from.id,
    messageId = query.message.message_id;
  const action = query.data ?? '';
  const list = action.match(/^tv:(follows|issues):(\d+)$/);
  if (list) {
    await (list[1] === 'follows' ? showTvFollows : showTvIssues)(deps, {
      user: user,
      chat: chat,
      page: Number(list[2]),
      messageId: messageId,
    });
    return true;
  }
  const unsubscribe = action.match(/^tu:([\da-f]{32})$/);
  if (unsubscribe) {
    const state = (await tvStates(deps, 'series_follows')).find(
      (item) => item.id === unsubscribe[1]
    );
    if (state?.kind === 'follow' && state.user === String(user) && state.chat === chat) {
      state.active = false;
      state.events.forEach((event) => {
        if (!event.delivered) {
          event.failed = true;
        }
      });
      await saveTvState(deps, 'series_follows', state);
    }
    await showTvFollows(deps, {
      user: user,
      chat: chat,
      page: 0,
      messageId: messageId,
    });
    return true;
  }
  return false;
};
