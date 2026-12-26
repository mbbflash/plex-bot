import { extractImdbId, formatLegacyRequestId, requireImdbId } from '../domain/imdb-identity';
import type { RequestRecord } from '../domain/request';
import { creator, linkedTitle, type AdminCard } from './request-log-view';
import { rich } from './ask/rich';
import { smallPreview } from './telegram-messages';

/** Messaggio senza pulsanti per un film già presente su Plex. */
export const satisfiedCard = (
  request: Pick<RequestRecord, 'id' | 'madeby'>,
  availability: string
): AdminCard => ({
  ...rich([
    '✅ ',
    linkedTitle(request.id),
    `\nC’era già su Plex · chiesto da ${creator(request.madeby)}\n\n${availability}`,
  ]),
  link_preview_options: smallPreview(requireImdbId(request.id)),
});

/**
 * Ricava la chiave della richiesta dal testo di una scheda del vecchio formato, l'unica con pulsanti
 * che non portano il riferimento alla richiesta.
 */
export const requestKeyFromLog = (
  text: string
): Pick<RequestRecord, 'id' | 'season'> | undefined => {
  const imdbId = extractImdbId(text);
  if (!imdbId) {
    return undefined;
  }
  const season = text.match(/Stagione:\s*S(\d+)/i)?.[1];
  return {
    id: formatLegacyRequestId(imdbId),
    ...(season === undefined ? {} : { season: Number(season) }),
  };
};
