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
    const match = guid?.match(/(?:^imdb|com\.plexapp\.agents\.imdb):\/\/(tt\d{1,10})/i);
    if (match) {
      return match[1].toLowerCase();
    }
  }
  return undefined;
};

export const tmdbIdFromMetadata = ({ Guid }: PlexMetadata): number | undefined => {
  const [id] = (Guid ?? []).flatMap((guid) => guid.id?.match(/^tmdb:\/\/(\d{1,10})$/)?.[1] ?? []);
  return Number(id) || undefined;
};

/** Un numero assurdo arriva da un file con il nome sbagliato, non da un episodio vero. */
const MAX_INDEX = 10_000;
const validIndex = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= MAX_INDEX;

const latestEpisode = (episodes: PlexMetadata[]): PlexMetadata | undefined =>
  episodes.reduce<PlexMetadata | undefined>((latest, item) => {
    const order = latest
      ? (latest.parentIndex ?? 0) - (item.parentIndex ?? 0) || latest.index! - item.index!
      : -1;
    return latest && order > 0 ? latest : item;
  }, undefined);

export const summarizeEpisodes = (episodes: PlexMetadata[]): PlexShowDetails => {
  const grouped = new Map<number, PlexMetadata[]>();
  for (const episode of episodes) {
    if (validIndex(episode.parentIndex)) {
      let group = grouped.get(episode.parentIndex);
      if (!group) {
        group = [];
        grouped.set(episode.parentIndex, group);
      }
      group.push(episode);
    }
  }
  const seasonProgress = [...grouped.entries()]
    .map(([season, candidates]) => {
      const numbered = candidates.filter(({ index }) => validIndex(index));
      const latest = latestEpisode(numbered);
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
    ({ parentIndex, index }) => validIndex(parentIndex) && parentIndex > 0 && validIndex(index)
  );
  const latest = latestEpisode(regular);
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
