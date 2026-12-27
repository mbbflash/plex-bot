import type { RecapWords } from '../domain/recap-text';

type Values = Record<string, string | undefined>;

export interface RecapSettings {
  channel: string;
  words: RecapWords;
  covers: string[];
  since?: number;
  /** Le librerie della sezione «Anime e cartoni», come si chiamano su Plex. */
  animeLibraries: string[];
}

const parseSince = (value: string): number | undefined => {
  if (!value) {
    return undefined;
  }
  // La sera di quel giorno, in Italia: ciò che era già entrato sta nell'ultimo elenco a mano.
  const time = Date.parse(`${value}T20:00:00Z`);
  const exact =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(time) &&
    new Date(time).toISOString().startsWith(value);
  if (!exact || time > Date.now()) {
    throw new Error('RECAP_SINCE must be a past date such as 2026-01-31.');
  }
  return time;
};

const parseCovers = (value: string): string[] => {
  try {
    const covers = JSON.parse(value) as unknown;
    return Array.isArray(covers) ? covers.map(String) : [];
  } catch {
    return [];
  }
};

const parseNames = (value: string): string[] =>
  value
    .split(',')
    .map((name) => name.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 20);

/** Senza canale la funzione è spenta. */
export const parseRecap = (values: Values): RecapSettings | undefined => {
  const value = (name: string) => values[name]?.trim() ?? '';
  const channel = value('RECAP_CHANNEL_ID');
  if (!channel) {
    return undefined;
  }
  if (!/^-100\d{5,15}$/.test(channel)) {
    throw new Error('RECAP_CHANNEL_ID must start with -100.');
  }
  // Le prove non devono arrivare a chi usa Plex: in staging il recap esce solo nel canale di prova.
  if (value('BOT_STAGE') !== 'production' && channel !== value('TELEGRAM_LOG_CHANNEL_ID')) {
    throw new Error('Outside production RECAP_CHANNEL_ID must be the TELEGRAM_LOG_CHANNEL_ID.');
  }
  return {
    channel,
    words: {
      greeting: value('RECAP_GREETING').slice(0, 200) || 'Ciao a tutti!',
      closing: value('RECAP_CLOSING').slice(0, 200) || 'Buona visione! 🍿',
    },
    covers: parseCovers(value('RECAP_COVERS')),
    since: parseSince(value('RECAP_SINCE')),
    animeLibraries: parseNames(value('RECAP_ANIME_LIBRARIES')),
  };
};
