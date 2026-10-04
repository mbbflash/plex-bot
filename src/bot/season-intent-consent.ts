import { randomUUID } from 'node:crypto';
import { formatSeason } from '../domain/episode-code';
import { RequestRecord } from '../domain/request';
import { seasonContext, seasonIntentCovered, SeasonContext } from '../domain/season-intent';
import type { ResolvedDependencies } from './types';

export const requestSeasonConsent = async (
  existing: RequestRecord,
  context: SeasonContext | undefined,
  dependencies: ResolvedDependencies
): Promise<boolean> => {
  if (
    !context ||
    seasonIntentCovered(existing.season_intents, context.intent) ||
    (context.requestId && context.requestId === existing.request_id)
  ) {
    return false;
  }
  if (!existing.request_id) {
    const requestId = randomUUID();
    await dependencies.store.updateRequest(existing, { request_id: requestId });
    existing = { ...existing, request_id: requestId };
  }
  const consent = {
    ...seasonContext(context.chatId, context.intent),
    requestId: existing.request_id,
    originToken: context.originToken ?? context.token,
  };
  if (!dependencies.store.saveSeasonContexts) {
    throw new Error('Persistent season contexts unavailable');
  }
  await dependencies.store.saveSeasonContexts([consent]);
  const season = formatSeason(context.intent.season);
  await dependencies.api.sendMessage(
    context.chatId,
    `Esiste già una richiesta per ${season}.\nLa tua esigenza: ${consent.intent.label}\nVuoi aggiungerla alla stessa richiesta?`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: `Aggiungi questa esigenza alla richiesta ${season} già aperta`,
              callback_data: `sr:${consent.token}`,
            },
          ],
          [{ text: 'Annulla', callback_data: 'start:new' }],
        ],
      },
    }
  );
  return true;
};
