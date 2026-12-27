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
  year?: number;
  keys: string[];
}

type Client = Pick<PlexClient, 'verifyServer' | 'validateSections' | 'sectionItems' | 'episodes'>;

const READ_MS = 60_000;

/** Tutte le serie, con l'anno solo dove due hanno lo stesso titolo. Se manca una pagina fallisce tutto. */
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
    for (const item of await client.sectionItems(id, signal)) {
      if (item.ratingKey && item.title) {
        const imdb = imdbIdFromMetadata(item);
        const tmdb = tmdbIdFromMetadata(item);
        const name = imdb ?? (tmdb ? `tmdb${tmdb}` : `plex${item.ratingKey}`);
        const show = shows.get(name) ?? {
          title: item.title,
          year: item.year,
          imdb,
          tmdb,
          keys: [],
        };
        show.tmdb ??= tmdb;
        show.keys.push(item.ratingKey);
        shows.set(name, show);
      }
    }
  }
  const titles = [...shows.values()].map(({ title }) => title);
  const isShared = (title: string) => titles.indexOf(title) !== titles.lastIndexOf(title);
  return [...shows.values()].map(({ year, ...show }) =>
    year && isShared(show.title) ? { ...show, year } : show
  );
};

/** Gli episodi regolari di tutte le copie; `undefined` se una scheda non si legge. */
export const readEpisodes = async (
  client: Client,
  keys: string[]
): Promise<PlexSeasons | undefined> => {
  const seasons: PlexSeasons = {};
  for (const key of keys) {
    try {
      const { seasonProgress } = summarizeEpisodes(
        await client.episodes(key, AbortSignal.timeout(READ_MS))
      );
      for (const { season, episodes } of seasonProgress.filter((item) => item.season > 0)) {
        const regular = episodes.filter((episode) => episode > 0);
        seasons[season] = [...new Set([...(seasons[season] ?? []), ...regular])];
      }
    } catch (error) {
      // Il server risponde, è questa scheda a non leggersi: magari è appena stata tolta.
      if (error instanceof PlexClientError && !error.endpointFailure) {
        return undefined;
      }
      throw error;
    }
  }
  return seasons;
};
