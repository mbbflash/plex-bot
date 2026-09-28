import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { disabledPlexAvailability, PlexAvailability } from '../domain/plex-availability';
import { formatSeasonCoverage } from '../domain/plex-format';
import { formatSeason } from '../domain/request';
import { withLogReference } from './templates';
import type { TelegramApi } from './types';

interface SeasonConfirmationRequest {
  chatId: number;
  imdbId: string;
  season: number;
  /** Messaggio "già soddisfatta" da ritirare se l'utente conferma. */
  logMsgId?: number;
}

/**
 * Mostra la copertura Plex della stagione e chiede conferma. È condivisa dal prompt a testo
 * libero e dalla scorciatoia "Nuovi episodi", così entrambi seguono lo stesso percorso.
 */
export const sendSeasonConfirmation = async (
  dependencies: { api: TelegramApi; plex?: PlexAvailability },
  { chatId, imdbId, season, logMsgId }: SeasonConfirmationRequest
): Promise<void> => {
  const availability = await (dependencies.plex ?? disabledPlexAvailability).find(imdbId, 'series');
  const seasonCode = formatSeason(season);
  await dependencies.api.sendMessage(
    chatId,
    `${formatSeasonCoverage(availability, season)}\n\nVuoi inoltrare la richiesta per ${seasonCode}?\n${formatItalianImdbUrl(imdbId)}`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: `✅ Richiedi ${seasonCode} / episodi mancanti`,
              callback_data: withLogReference(`series-season:${imdbId}:${season}`, logMsgId),
            },
          ],
          [
            {
              text: '✏️ Cambia stagione',
              callback_data: withLogReference(`season:start:${imdbId}`, logMsgId),
            },
          ],
        ],
      },
    }
  );
};
