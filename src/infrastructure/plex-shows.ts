import type { PlexEnvironment } from '../config/environment';
import type { PlexSeasons } from '../domain/new-episodes';
import type { PlexClient } from './plex-client';
import { PlexClientError } from './plex-client-error';
import { imdbIdFromMetadata, summarizeEpisodes, tmdbIdFromMetadata } from './plex-metadata';

/** Una serie su Plex; le copie in librerie diverse sono la stessa serie. */
export interface PlexShow {
  title: string;
  imdb?: string;
  tmdb?: number;
  keys: string[];
  seasons: PlexSeasons;
}

type Client = Pick<
  PlexClient,
  'verifyServer' | 'validateSections' | 'sectionItems' | 'sectionSeasons' | 'episodes'
>;

const READ_MS = 60_000;

/** Tutte le serie con il numero di episodi per stagione. Se manca una pagina fallisce tutto. */
export const readShows = async (
  client: Client,
  { showLibraryIds }: Pick<PlexEnvironment, 'showLibraryIds'>
): Promise<PlexShow[]> => {
  const signal = AbortSignal.timeout(READ_MS);
  await client.verifyServer(signal);
  await client.validateSections(signal);
  const shows = new Map<string, PlexShow>();
  // Una libreria alla volta: è un lavoro in background e Plex gira su un PC di casa.
  for (const id of showLibraryIds) {
    const byKey = new Map<string, PlexShow>();
    for (const item of await client.sectionItems(id, signal)) {
      if (item.ratingKey && item.title) {
        const imdb = imdbIdFromMetadata(item);
        const tmdb = tmdbIdFromMetadata(item);
        const name = imdb ?? (tmdb ? `tmdb${tmdb}` : `plex${item.ratingKey}`);
        const show = shows.get(name) ?? { title: item.title, imdb, tmdb, keys: [], seasons: {} };
        show.tmdb ??= tmdb;
        show.keys.push(item.ratingKey);
        shows.set(name, show);
        byKey.set(item.ratingKey, show);
      }
    }
    for (const { parentRatingKey, index, leafCount } of await client.sectionSeasons(id, signal)) {
      const show = byKey.get(parentRatingKey ?? '');
      // La stagione 0 raccoglie gli speciali.
      if (show && Number.isSafeInteger(index) && index! > 0) {
        show.seasons[index!] = Math.max(show.seasons[index!] ?? 0, leafCount ?? 0);
      }
    }
  }
  return [...shows.values()];
};

/** L'ultimo episodio della stagione tra tutte le copie; `undefined` se la scheda non si legge. */
export const latestEpisode = async (
  client: Client,
  keys: string[],
  season: number
): Promise<number | undefined> => {
  let latest = 0;
  for (const key of keys) {
    try {
      const { seasonProgress } = summarizeEpisodes(
        await client.episodes(key, AbortSignal.timeout(READ_MS))
      );
      const found = seasonProgress.find((item) => item.season === season);
      latest = Math.max(latest, found?.latestEpisode?.episode ?? 0);
    } catch (error) {
      // Il server risponde, è questa scheda a non leggersi: magari è appena stata tolta.
      if (error instanceof PlexClientError && !error.endpointFailure) {
        return undefined;
      }
      throw error;
    }
  }
  return latest;
};
