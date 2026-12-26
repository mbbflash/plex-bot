import type { ResolvedDependencies } from '../types';
import type { CallbackQuery } from 'grammy/types';
import { tvButton, tvPresent } from '../tv-common';
import { showTvHome, showTvPicker } from '../tv-views';

import { prepareTvUpdate, prepareTvWhole } from '../tv-planning';
export const handleTvLegacy = async (query: CallbackQuery, deps: ResolvedDependencies) => {
  if (!query.message) {
    return false;
  }
  const chat = query.message.chat.id,
    user = query.from.id,
    messageId = query.message.message_id;
  const action = query.data ?? '';
  // v1 intents are never silently converted from an open-ended threshold.
  if (action.startsWith('sr:')) {
    const old = await deps.store.getSeasonContext?.(action.slice(3));
    if (old?.chatId === chat) {
      await prepareTvUpdate(deps, {
        user: user,
        chat: chat,
        imdb: old.intent.imdbId,
        season: old.intent.season,
        messageId: messageId,
      });
    } else {
      await tvPresent(deps, {
        chat: chat,
        text: 'Scelta non valida. Riapri la scheda.',
        keyboard: [[tvButton('Nuova richiesta', 'start:new')]],
        messageId: messageId,
      });
    }
    return true;
  }
  const legacy = action.match(
    /^(?:ss|series-season|season:update):(tt\d{1,10}):(\d{1,4})(?::\d+)?$/
  );
  if (legacy) {
    await prepareTvUpdate(deps, {
      user: user,
      chat: chat,
      imdb: legacy[1],
      season: Number(legacy[2]),
      messageId: messageId,
    });
    return true;
  }
  const card = action.match(/^sc:(tt\d{1,10})(?::(back|pick))?$/);
  if (card) {
    if (card[2] === 'pick') {
      await showTvPicker(deps, {
        chat: chat,
        imdb: card[1],
        page: 0,
        messageId: messageId,
      });
    } else {
      await showTvHome(deps, {
        user: user,
        chat: chat,
        imdb: card[1],
        messageId: messageId,
      });
    }
    return true;
  }
  const oldWhole = action.match(/^series:(tt\d{1,10})$/);
  if (oldWhole) {
    await prepareTvWhole(deps, {
      user: user,
      chat: chat,
      imdb: oldWhole[1],
      messageId: messageId,
    });
    return true;
  }
  return false;
};
