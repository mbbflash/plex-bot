import { createHash } from 'node:crypto';
import type { InlineKeyboardButton, CallbackQuery } from 'grammy/types';
import type { RequestRecord } from '../domain/request';
import { episodeList, remainingEpisodes, type EpisodeGoal } from '../domain/episode-goals';
import type { ResolvedDependencies } from './types';
import { isMessageNotModified } from './telegram-messages';
import { seasonIntentLog } from '../domain/season-intent';

export const tvAdminAuthorized = async (
  deps: ResolvedDependencies,
  query: CallbackQuery
): Promise<boolean> => {
  if (!query.message || query.from.is_bot) {
    return false;
  }
  if (query.message.chat.type === 'private') {
    return query.message.chat.id === query.from.id;
  }
  try {
    const member = await deps.api.getChatMember(query.message.chat.id, query.from.id);
    return member.status === 'creator' || member.status === 'administrator';
  } catch {
    return false;
  }
};

export const pendingLegacy = (request: RequestRecord): boolean =>
  request.legacy_verification === 'pending' ||
  (!!request.season_intents && !['verified', 'denied'].includes(request.legacy_verification ?? ''));

export const adminScope = (request: RequestRecord): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        request.request_id,
        request.id,
        request.season,
        request.users,
        request.episode_goals,
        request.season_intents,
        request.legacy_verification,
        request.status,
      ])
    )
    .digest('hex');

export const openGoal = (goal: EpisodeGoal): boolean =>
  goal.status === 'active' || goal.status === 'paused';

export const goalDescription = (goal: EpisodeGoal): string => {
  const episodes = episodeList(remainingEpisodes(goal));
  const scope = goal.generic ? 'stagione richiesta, episodi non specificati' : episodes;
  return `${scope.length > 400 ? `${remainingEpisodes(goal).length} episodi richiesti` : scope} · audio ${goal.language === 'it' ? 'italiano' : 'qualsiasi lingua'}`;
};

export const legacyDescription = (request: RequestRecord): string =>
  `Richiesta precedente: ${request.season_intents ? seasonIntentLog(request.season_intents) : 'intero ambito riportato nella richiesta originale'}.`;

/** Edit the canonical message only; identical panels are successful replays. */
export const editAdminPanel = async (
  deps: ResolvedDependencies,
  request: RequestRecord,
  text: string,
  keyboard: InlineKeyboardButton[][]
) => {
  try {
    await deps.api.editMessageText(request.chat_id!, Number(request.msg_id), text, {
      reply_markup: { inline_keyboard: keyboard },
      link_preview_options: { is_disabled: true },
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
};
