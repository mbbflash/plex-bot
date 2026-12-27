export { pendingLegacy } from '../domain/legacy-request';
import { createHash } from 'node:crypto';
import type { InlineKeyboardButton } from 'grammy/types';
import type { RequestRecord } from '../domain/request';
import { episodeList, remainingEpisodes, type EpisodeGoal } from '../domain/episode-goals';
import type { ResolvedDependencies } from './types';
import { isMessageNotModified } from './telegram-messages';
import { adminKeyboard } from './admin-actions';
import { requestCard, type AdminCard } from './request-log-view';
import { seasonIntentLog } from '../domain/season-intent';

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
  deps: Pick<ResolvedDependencies, 'api'>,
  request: Pick<RequestRecord, 'chat_id' | 'msg_id'>,
  { text, ...options }: AdminCard,
  keyboard: InlineKeyboardButton[][]
) => {
  try {
    await deps.api.editMessageText(request.chat_id!, Number(request.msg_id), text, {
      ...options,
      reply_markup: { inline_keyboard: keyboard },
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
};

/** La scheda con i suoi pulsanti; `notice` spiega in fondo che cosa è appena successo. */
export const showAdminCard = (
  deps: Pick<ResolvedDependencies, 'api'>,
  request: RequestRecord,
  notice?: string
) =>
  editAdminPanel(
    deps,
    request,
    requestCard(request, notice ? [notice] : undefined),
    adminKeyboard(request).reply_markup.inline_keyboard
  );
