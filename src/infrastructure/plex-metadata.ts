import type { PlexShowDetails } from '../domain/plex-availability';
import type { PlexMetadata } from './plex-client';

export const toDate = (seconds?: number): Date | undefined => {
  if (typeof seconds !== 'number') {
    return undefined;
  }
  const date = new Date(seconds * 1_000);
  return Number.isNaN(date.valueOf()) ? undefined : date;
};

export const imdbIdFromMetadata = (metadata: PlexMetadata): string | undefined => {
  const guids = [...(metadata.Guid ?? []).map(({ id }) => id), metadata.guid];
  for (const guid of guids) {
    const match = guid?.match(/(?:^imdb|com\.plexapp\.agents\.imdb):\/\/(tt\d+)/i);
    if (match) {
      return match[1].toLowerCase();
    }
  }
  return undefined;
};

export const summarizeEpisodes = (episodes: PlexMetadata[]): PlexShowDetails => {
  const grouped = new Map<number, PlexMetadata[]>();
  for (const episode of episodes) {
    if (typeof episode.parentIndex === 'number' && episode.parentIndex >= 0) {
      grouped.set(episode.parentIndex, [...(grouped.get(episode.parentIndex) ?? []), episode]);
    }
  }
  const seasonProgress = [...grouped.entries()]
    .map(([season, candidates]) => {
      const numbered = candidates.filter(({ index }) => typeof index === 'number' && index >= 0);
      const latest = numbered.toSorted((left, right) => left.index! - right.index!).at(-1);
      return {
        season,
        episodeCount: numbered.length,
        episodes: [...new Set(numbered.map(({ index }) => index!))].toSorted((a, b) => a - b),
        latestEpisode: latest
          ? { episode: latest.index!, addedAt: toDate(latest.addedAt) }
          : undefined,
      };
    })
    .toSorted((left, right) => left.season - right.season);
  const regular = episodes.filter(
    ({ parentIndex, index }) =>
      typeof parentIndex === 'number' && parentIndex > 0 && typeof index === 'number' && index >= 0
  );
  const latest = regular
    .toSorted((left, right) => left.parentIndex! - right.parentIndex! || left.index! - right.index!)
    .at(-1);
  return {
    kind: 'series',
    seasons: [...new Set(regular.map(({ parentIndex }) => parentIndex!))].toSorted((a, b) => a - b),
    specials: episodes.filter(({ parentIndex }) => parentIndex === 0).length,
    seasonProgress,
    latestEpisode: latest
      ? { season: latest.parentIndex!, episode: latest.index!, addedAt: toDate(latest.addedAt) }
      : undefined,
  };
};
