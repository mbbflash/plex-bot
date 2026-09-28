const twoDigits = (value: number): string => String(value).padStart(2, '0');

/** Formatta una stagione come codice Plex, senza troncare numeri oltre due cifre. */
export const formatSeason = (season: number): string => `S${twoDigits(season)}`;

export const formatEpisodeNumber = (episode: number): string => `E${twoDigits(episode)}`;

export const formatEpisodeCode = (season: number, episode: number): string =>
  `${formatSeason(season)}${formatEpisodeNumber(episode)}`;
