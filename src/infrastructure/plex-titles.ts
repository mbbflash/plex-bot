import type { PlexEnvironment } from '../config/environment';
import type { LibraryTitle } from '../domain/recap-news';
import type { PlexClient, PlexMetadata } from './plex-client';
import { imdbIdFromMetadata, toDate } from './plex-metadata';

const isAnime = (library = '') => /\banime\b/i.test(library);

/** Un file che Plex non ha riconosciuto ha solo il proprio nome: non si annuncia. */
const identities = (metadata: PlexMetadata): string[] => {
  const plex = metadata.guid?.match(/^plex:\/\/\w+\/(\w+)$/)?.[1];
  return [imdbIdFromMetadata(metadata), plex].filter((key) => key !== undefined);
};

const added = (metadata: PlexMetadata) => toDate(metadata.addedAt)?.valueOf() ?? 0;

type Client = Pick<
  PlexClient,
  'verifyServer' | 'validateSections' | 'sectionItems' | 'sectionSeasons'
>;

/**
 * Titoli e stagioni di tutte le librerie, come li mostra Plex. Serve una volta al mese, quindi ha
 * una lettura propria: conservarli a ogni giro di 30 minuti costerebbe di più. Se manca anche una
 * sola pagina fallisce tutto, perché un elenco a metà non deve diventare un recap.
 */
export const readLibraryTitles = async (
  client: Client,
  config: Pick<PlexEnvironment, 'movieLibraryIds' | 'showLibraryIds'>,
  signal: AbortSignal
): Promise<LibraryTitle[]> => {
  await client.verifyServer(signal);
  const libraries = await client.validateSections(signal);
  const titles: LibraryTitle[] = [];
  const read = async (id: string, kind: 'film' | 'series') => {
    const seasons = new Map<string, LibraryTitle['seasons']>();
    if (kind === 'series') {
      for (const season of await client.sectionSeasons(id, signal)) {
        // La stagione 0 raccoglie gli speciali.
        if (season.parentRatingKey && season.index) {
          const known = seasons.get(season.parentRatingKey) ?? [];
          known.push({ number: season.index, addedAt: added(season) });
          seasons.set(season.parentRatingKey, known);
        }
      }
    }
    for (const item of await client.sectionItems(id, signal)) {
      const keys = identities(item);
      if (keys.length && item.title) {
        titles.push({
          keys,
          kind: isAnime(libraries.get(id)?.title) ? 'anime' : kind,
          title: item.title,
          year: item.year,
          addedAt: added(item),
          seasons: seasons.get(item.ratingKey ?? '') ?? [],
        });
      }
    }
  };
  // Una libreria alla volta: è un lavoro in background e Plex gira su un PC di casa.
  for (const id of config.movieLibraryIds) {
    await read(id, 'film');
  }
  for (const id of config.showLibraryIds) {
    await read(id, 'series');
  }
  return titles;
};
