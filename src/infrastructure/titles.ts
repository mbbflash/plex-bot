import { splitYear, type TitleCatalog } from '../domain/title-catalog';
import type { TmdbSwitch } from '../domain/tmdb-switch';
import { disabledTvCatalog, type TvEpisodeCatalog } from '../domain/tv-catalog';
import { ImdbTitles } from './imdb-titles';
import { TmdbTitles } from './tmdb-titles';

type Active = Pick<TmdbSwitch, 'enabled'>;
const always: Active = { enabled: async () => true };

/**
 * IMDb risponde a quasi tutto. TMDB si chiama solo quando IMDb non trova nulla o non risponde, e
 * per le serie, perché IMDb non dice quali stagioni sono uscite.
 */
export const createTitleCatalog = (
  tmdbToken?: string,
  active: Active = always,
  imdb: TitleCatalog = new ImdbTitles(),
  tmdb: TitleCatalog | undefined = tmdbToken ? new TmdbTitles(tmdbToken) : undefined
): TitleCatalog => {
  if (!tmdb) {
    return imdb;
  }
  const reserve = async (): Promise<TitleCatalog | undefined> =>
    (await active.enabled()) ? tmdb : undefined;
  return {
    search: async (text, type) => {
      const found = await imdb.search(text, type);
      // Con un anno in coda chi cerca riprova da sé senza l'anno: prima si finisce con IMDb.
      if (found?.length || (found && splitYear(text))) {
        return found;
      }
      return (await (await reserve())?.search(text, type)) ?? found;
    },
    details: async (ref) => {
      const film = ref.type === 'movie' && ref.imdb ? await imdb.details(ref) : undefined;
      return (
        film ??
        (await (await reserve())?.details(ref)) ??
        (ref.type === 'series' ? imdb.details(ref) : undefined)
      );
    },
  };
};

/** Il catalogo delle stagioni segue la stessa scelta: da spento risponde come se non ci fosse. */
export const switchedTvCatalog = (
  catalog: Required<TvEpisodeCatalog>,
  active: Active
): TvEpisodeCatalog => {
  const current = async (): Promise<TvEpisodeCatalog> =>
    (await active.enabled()) ? catalog : disabledTvCatalog;
  return {
    series: async (imdbId) => (await current()).series(imdbId),
    season: async (imdbId, season) => (await current()).season(imdbId, season),
    seasons: async (imdbId, seasons) => (await current()).seasons?.(imdbId, seasons),
  };
};
