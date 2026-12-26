import type { CallbackQuery } from 'grammy/types';
import { showSeasonCard, showSeasonPicker, showSeriesCard } from '../series-card';
import * as template from '../templates';
import { clearInlineKeyboard } from '../telegram-messages';
import type { ResolvedDependencies } from '../types';

/**
 * Navigazione tra scheda della serie, griglia e scheda della stagione. I passaggi successivi
 * al primo modificano lo stesso messaggio per non lasciare in chat schede ancora cliccabili.
 * Restituisce `false` se l'azione non riguarda la navigazione.
 */
export const handleSeriesNavigation = async (
  message: NonNullable<CallbackQuery['message']>,
  action: string,
  dependencies: ResolvedDependencies
): Promise<boolean> => {
  const chatId = message.chat.id;
  const editMessageId = message.message_id;
  const card = action.match(/^sc:(tt\d{1,10})(?::(back|pick))?$/);
  if (card) {
    const [, imdbId, mode] = card;
    if (mode === 'pick') {
      await showSeasonPicker(dependencies, { chatId, imdbId, editMessageId });
    } else if (mode === 'back') {
      await showSeriesCard(dependencies, { chatId, imdbId, editMessageId });
    } else {
      // La scheda IMDb resta nello storico; la scheda Plex parte come nuovo messaggio.
      await clearInlineKeyboard(dependencies.api, chatId, editMessageId);
      await showSeriesCard(dependencies, { chatId, imdbId });
    }
    return true;
  }
  const season = action.match(/^ss:(tt\d{1,10}):(\d{1,4})$/);
  if (season) {
    await showSeasonCard(dependencies, {
      chatId,
      imdbId: season[1],
      season: Number(season[2]),
      editMessageId,
    });
    return true;
  }
  // Pulsanti legacy "Nuovi episodi" e "Nuova stagione": il riferimento al log viene ignorato.
  const legacySeason = action.match(/^season:update:(tt\d{1,10}):(\d{1,4})(?::\d+)?$/);
  if (legacySeason) {
    await clearInlineKeyboard(dependencies.api, chatId, editMessageId);
    await showSeasonCard(dependencies, {
      chatId,
      imdbId: legacySeason[1],
      season: Number(legacySeason[2]),
    });
    return true;
  }
  const otherSeason = action.match(/^season:start:(tt\d{1,10})(?::\d+)?$/);
  if (otherSeason) {
    await clearInlineKeyboard(dependencies.api, chatId, editMessageId);
    await dependencies.api.sendMessage(chatId, template.seasonPrompt(otherSeason[1]), {
      reply_markup: { force_reply: true },
    });
    return true;
  }
  return false;
};
