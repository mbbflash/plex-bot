import type { PlexEnvironment } from '../config/environment';
import type { LibraryReading, LibraryTitle } from '../domain/recap-news';
import type { PlexClient, PlexMetadata } from './plex-client';
import { imdbIdFromMetadata, toDate } from './plex-metadata';

/** Conta solo lettere e numeri: «Anime / Cartoni» e «anime/cartoni» sono la stessa libreria. */
const plainName = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Senza nomi configurati vale la parola «Anime» nel nome della libreria. */
const animeIn = (names: string[]) => {
  const wanted = new Set(names.map(plainName));
  return (library = '') =>
    names.length ? wanted.has(plainName(library)) : /\banime\b/i.test(library);
};

/** Pochi nomi e corti: l'avviso deve sempre stare in un messaggio di Telegram. */
const quoted = (names: string[]) =>
  names
    .slice(0, 10)
    .map((name) => `"${name.slice(0, 60)}"`)
    .join(', ');

/** Un nome sbagliato sposterebbe i titoli tra film e serie senza che nessuno capisca perché. */
const nameWarnings = (names: string[], read: string[], all: string[]): string[] => {
  const missing = (libraries: string[]) => {
    const known = new Set(libraries.map(plainName));
    return names.filter((name) => !known.has(plainName(name)));
  };
  const absent = missing(all);
  const unread = missing(read).filter((name) => !absent.includes(name));
  return [
    ...(absent.length
      ? [
          `Su Plex non trovo queste librerie di anime e cartoni; ${quoted(absent)}. I loro titoli possono essere finiti tra film e serie. Le librerie che leggo sono ${quoted(read)}.`,
        ]
      : []),
    ...(unread.length
      ? [
          `Queste librerie di anime e cartoni esistono su Plex, ma il bot non le legge; ${quoted(unread)}. I loro titoli mancano dal recap.`,
        ]
      : []),
  ];
};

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
  signal: AbortSignal,
  animeLibraries: string[] = []
): Promise<LibraryReading> => {
  await client.verifyServer(signal);
  const libraries = await client.validateSections(signal);
  const titles: LibraryTitle[] = [];
  const isAnime = animeIn(animeLibraries);
  const add = async (id: string, kind: 'film' | 'series') => {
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
    await add(id, 'film');
  }
  for (const id of config.showLibraryIds) {
    await add(id, 'series');
  }
  const read = [...config.movieLibraryIds, ...config.showLibraryIds];
  const names = (ids: Iterable<string>) => [...ids].map((id) => libraries.get(id)?.title ?? '');
  return { titles, warnings: nameWarnings(animeLibraries, names(read), names(libraries.keys())) };
};
