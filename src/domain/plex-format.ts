import type { AvailabilityResult, PlexAvailabilityEntry } from './plex-availability';
import { formatSeason } from './request';

const dateFormatter = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Rome',
});
const relativeFormatter = new Intl.RelativeTimeFormat('it-IT', { numeric: 'always' });

export const formatEpisodeCode = (season: number, episode: number): string =>
  `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;

export const formatAddedAt = (date: Date | undefined, now = new Date()): string | undefined => {
  if (!date || Number.isNaN(date.valueOf())) {
    return undefined;
  }
  const days = Math.round((date.valueOf() - now.valueOf()) / 86_400_000);
  const relative =
    Math.abs(days) < 60
      ? relativeFormatter.format(days, 'day')
      : relativeFormatter.format(Math.round(days / 30.44), 'month');
  return `Aggiunto il ${dateFormatter.format(date)} (${relative})`;
};

const formatEntry = (entry: PlexAvailabilityEntry): string => {
  const lines = [`Libreria: ${entry.libraryTitle}`];
  if (entry.details.kind === 'movie') {
    const date = formatAddedAt(entry.details.addedAt);
    return [...lines, ...(date ? [date] : [])].join('\n');
  }
  const { latestEpisode, seasons, specials } = entry.details;
  if (seasons.length > 0) {
    lines.push(
      `Stagioni: ${seasons.map((season) => `S${String(season).padStart(2, '0')}`).join(', ')}`
    );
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
