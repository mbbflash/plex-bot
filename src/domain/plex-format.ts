import type { AvailabilityResult, PlexAvailabilityEntry } from './plex-availability';
import { romeDay } from './calendar-day';
import { formatEpisodeCode, formatSeason } from './episode-code';

const dateFormatter = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Rome',
});
const timeFormatter = new Intl.DateTimeFormat('it-IT', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Europe/Rome',
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const unit = (value: number, singular: string, plural: string): string =>
  `${value} ${value === 1 ? singular : plural}`;

const isValidDate = (date: Date | undefined): date is Date =>
  date !== undefined && !Number.isNaN(date.valueOf());

/** Età troncata con al massimo due unità: giorni e ore soltanto nella prima settimana. */
export const formatElapsed = (date: Date, now = new Date()): string => {
  const elapsed = now.valueOf() - date.valueOf();
  if (elapsed < MINUTE) {
    return 'pochi istanti fa';
  }
  if (elapsed < HOUR) {
    return `${unit(Math.floor(elapsed / MINUTE), 'minuto', 'minuti')} fa`;
  }
  if (elapsed < DAY) {
    return `${unit(Math.floor(elapsed / HOUR), 'ora', 'ore')} fa`;
  }
  const days = Math.floor(elapsed / DAY);
  if (elapsed < WEEK) {
    const hours = Math.floor((elapsed % DAY) / HOUR);
    const dayText = unit(days, 'giorno', 'giorni');
    return hours > 0 ? `${dayText} e ${unit(hours, 'ora', 'ore')} fa` : `${dayText} fa`;
  }
  if (days < 60) {
    return `${days} giorni fa`;
  }
  const months = Math.floor(days / 30.44);
  return months < 12
    ? `${unit(months, 'mese', 'mesi')} fa`
    : `${unit(Math.floor(months / 12), 'anno', 'anni')} fa`;
};

const monthFormatter = new Intl.DateTimeFormat('it-IT', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Rome',
});
const RECENT_DAYS = 30;
/** Plex nasce nel 2008: una data precedente, o futura, è un errore della libreria. */
const PLEX_BIRTH = Date.UTC(2008, 0);

/** "da ieri", "da 12 giorni" o "da marzo 2024" per la data più vecchia; contano i giorni italiani. */
export const plexSince = (dates: (Date | undefined)[], now = new Date()): string | undefined => {
  const [first] = dates
    .filter(isValidDate)
    .map((date) => date.valueOf())
    .filter((time) => time >= PLEX_BIRTH)
    .toSorted((left, right) => left - right);
  if (first === undefined || first > now.valueOf()) {
    return undefined;
  }
  const date = new Date(first);
  const days = Math.round((Date.parse(romeDay(now)) - Date.parse(romeDay(date))) / DAY);
  if (days > RECENT_DAYS) {
    return `da ${monthFormatter.format(date)}`;
  }
  return ['da oggi', 'da ieri'][days] ?? `da ${days} giorni`;
};

/** Data italiana del caricamento con l'orario nella prima settimana, seguita dall'età. */
export const formatUploadDate = (date: Date | undefined, now = new Date()): string | undefined => {
  if (!isValidDate(date)) {
    return undefined;
  }
  const time = now.valueOf() - date.valueOf() < WEEK ? ` alle ${timeFormatter.format(date)}` : '';
  return `il ${dateFormatter.format(date)}${time} (${formatElapsed(date, now)})`;
};

export const formatAddedAt = (date: Date | undefined, now = new Date()): string | undefined => {
  const upload = formatUploadDate(date, now);
  return upload ? `Aggiunto ${upload}` : undefined;
};

const formatEntry = (entry: PlexAvailabilityEntry): string => {
  const lines = [`Libreria: ${entry.libraryTitle}`];
  if (entry.details.kind === 'movie') {
    const date = formatAddedAt(entry.details.addedAt);
    return [...lines, ...(date ? [date] : [])].join('\n');
  }
  const { latestEpisode, seasons, specials } = entry.details;
  if (seasons.length > 0) {
    lines.push(`Stagioni: ${seasons.map(formatSeason).join(', ')}`);
  } else if (specials > 0) {
    lines.push('Sono disponibili soltanto speciali.');
  }
  if (latestEpisode) {
    lines.push(
      `Ultimo episodio caricato: ${formatEpisodeCode(latestEpisode.season, latestEpisode.episode)}`
    );
    const date = formatAddedAt(latestEpisode.addedAt);
    if (date) {
      lines.push(date);
    }
  }
  if (specials > 0) {
    lines.push(`Speciali disponibili: ${specials}`);
  }
  return lines.join('\n');
};

export const formatAvailability = (result: AvailabilityResult): string => {
  if (result.status !== 'present') {
    return '';
  }
  const message = `È già disponibile su Plex.\n\n${result.entries.map(formatEntry).join('\n\n')}`;
  return message.length <= 4096 ? message : `${message.slice(0, 4093)}...`;
};

/** Stagione regolare più alta presente in qualsiasi libreria; gli speciali (S00) sono esclusi. */
export const latestRegularSeason = (result: AvailabilityResult): number | undefined => {
  if (result.status !== 'present') {
    return undefined;
  }
  const seasons = result.entries.flatMap((entry) =>
    entry.details.kind === 'series' ? entry.details.seasons.filter((season) => season > 0) : []
  );
  return seasons.length > 0 ? Math.max(...seasons) : undefined;
};

/** Descrive soltanto ciò che Plex contiene per una stagione, senza inferirne la completezza. */
export const formatSeasonCoverage = (result: AvailabilityResult, season: number): string => {
  const seasonCode = formatSeason(season);
  if (result.status === 'unknown') {
    return `Non riesco a verificare la disponibilità di ${seasonCode} su Plex.`;
  }
  if (result.status === 'absent') {
    return `La serie non è attualmente presente su Plex; ${seasonCode} non è verificabile.`;
  }
  const entries = result.entries.filter((entry) => entry.details.kind === 'series');
  const blocks = entries.map((entry) => {
    if (entry.details.kind !== 'series') {
      return '';
    }
    const progress = entry.details.seasonProgress.find((item) => item.season === season);
    if (!progress) {
      return `Libreria: ${entry.libraryTitle}\n${seasonCode} non è attualmente presente.`;
    }
    if (!progress.latestEpisode) {
      return `Libreria: ${entry.libraryTitle}\n${seasonCode} è presente, ma la numerazione degli episodi non è disponibile.`;
    }
    const count = ` (${progress.episodeCount} episodi numerati)`;
    return `Libreria: ${entry.libraryTitle}\nPlex arriva attualmente fino a ${formatEpisodeCode(season, progress.latestEpisode.episode)}${count}.`;
  });
  return blocks.length > 0
    ? blocks.join('\n\n')
    : `La serie non è attualmente presente su Plex; ${seasonCode} non è verificabile.`;
};
