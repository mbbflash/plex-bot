const twoDigits = (value: number): string => String(value).padStart(2, '0');

export const formatEpisodeNumber = (episode: number): string => `E${twoDigits(episode)}`;
