import type { TitleCatalog } from '../domain/title-catalog';
import { ImdbTitles } from './imdb-titles';
import { TmdbTitles } from './tmdb-titles';

/** Con una chiave TMDB cerca in italiano; IMDb resta la riserva e l'unica fonte senza chiave. */
export const createTitleCatalog = (
  tmdbToken?: string,
  imdb: TitleCatalog = new ImdbTitles(),
  tmdb: TitleCatalog | undefined = tmdbToken ? new TmdbTitles(tmdbToken) : undefined
): TitleCatalog =>
  tmdb
    ? {
        search: async (text) => (await tmdb.search(text)) ?? imdb.search(text),
        details: async (ref) => (await tmdb.details(ref)) ?? imdb.details(ref),
      }
    : imdb;
