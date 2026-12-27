/** Gli ID veri hanno al massimo otto cifre; uno più lungo non starebbe nei pulsanti. */
const IMDB_ID_PATTERN = /\b(tt\d{1,10})\b/i;

export const extractImdbId = (value: string): string | undefined =>
  value.match(IMDB_ID_PATTERN)?.[1]?.toLowerCase();

export const requireImdbId = (value: string): string => {
  const imdbId = extractImdbId(value);
  if (!imdbId) {
    throw new Error('Invalid IMDb ID.');
  }
  return imdbId;
};

export const formatItalianImdbUrl = (value: string): string =>
  `https://www.imdb.com/it/title/${requireImdbId(value)}/`;

export const formatLegacyRequestId = (value: string): string =>
  `imdb.com/title/${requireImdbId(value)}`;
