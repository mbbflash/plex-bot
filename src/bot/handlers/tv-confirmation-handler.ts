import type { ResolvedDependencies } from '../types';
import type { CallbackQuery } from 'grammy/types';
import { ownedTvContext, saveTvState, tvButton, tvPresent } from '../tv-common';
import { showTvHome } from '../tv-views';
import { showTvSummary } from '../tv-planning';
import { confirmTvRequest } from '../tv-request';
import { confirmTvFollow } from '../tv-follow';
import { confirmTvIssue } from '../tv-issues';
import { confirmGenericSeries } from '../tv-generic-series';
export const handleTvConfirmation = async (query: CallbackQuery, deps: ResolvedDependencies) => {
  if (!query.message) {
    return false;
  }
  const chat = query.message.chat.id,
    user = query.from.id,
    messageId = query.message.message_id;
  const action = query.data ?? '';
  const confirmation = action.match(/^(tc|td|tl|tx):([\da-f-]{36})(?::(\d+))?$/);
  if (confirmation) {
    const context = await ownedTvContext(deps, confirmation[2], user, chat);
    if (!context) {
      await tvPresent(deps, {
        chat: chat,
        text: 'Questa scelta è scaduta o non appartiene a questa chat. Riapri la scheda.',
        keyboard: [[tvButton('Nuova richiesta', 'start:new')]],
        messageId: messageId,
      });
      return true;
    }
    if (confirmation[1] === 'tx') {
      context.consumed = true;
      await saveTvState(deps, 'series_request_batches', context);
      await showTvHome(deps, {
        user: user,
        chat: chat,
        imdb: context.imdb,
        messageId: messageId,
      });
    } else if (confirmation[1] === 'td' || confirmation[1] === 'tl') {
      if (context.mode !== 'request' || context.consumed || context.done.length) {
        return true;
      }
      if (confirmation[1] === 'tl') {
        context.goals.forEach((item) => {
          item.goal.language = item.goal.language === 'it' ? 'any' : 'it';
        });
      }
      await showTvSummary(deps, context, messageId, Number(confirmation[3] ?? 0));
    } else if (context.mode === 'request') {
      await confirmTvRequest(deps, context, query.from.username, messageId);
    } else if (context.mode === 'follow') {
      await confirmTvFollow(deps, context, messageId);
    } else if (context.mode === 'issue') {
      await confirmTvIssue(deps, context, messageId);
    } else if (context.mode === 'whole-generic') {
      await confirmGenericSeries(deps, context, query.from.username, messageId);
    }
    return true;
  }
  // v1 intents are never silently converted from an open-ended threshold.
  return false;
};
