import { extractImdbId, formatLegacyRequestId } from '../domain/imdb-identity';
import type { RequestRecord } from '../domain/request';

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
