/** Un titolo finito di guardare, come lo registra Plex: chi, che cosa e quando. Non i minuti. */
export interface Viewing {
  account: number;
  at: number;
  /** Manca quando il titolo non è più nella libreria. */
  key?: string;
  /** Vuoto se Plex non lo dice: un film si riconosce allora dal numero. */
  title: string;
  released?: string;
  /** Presente solo per gli episodi. */
  episode?: { show: string; code: string };
}

export interface LibraryFilm {
  key: string;
  title: string;
  released?: string;
  addedAt: number;
  minutes?: number;
  bytes: number;
  imdb?: string;
}

export interface LibraryShow {
  key: string;
  title: string;
  addedAt: number;
  /** Durata tipica di un episodio. */
  minutes?: number;
  episodes: number;
  imdb?: string;
}

export interface ViewingLibrary {
  films: LibraryFilm[];
  shows: LibraryShow[];
}

/**
 * Che cosa è stato visto almeno una volta, da chiunque. Non dice chi: serve solo a trovare i titoli
 * mai guardati, e Plex andrebbe riletto dall'inizio ogni notte.
 */
export interface SeenTitles {
  films: Set<string>;
  shows: Map<string, { last: number; episodes: Set<string> }>;
}

export const noTitles = (): SeenTitles => ({ films: new Set(), shows: new Map() });

/** Un file sostituito cambia numero in Plex: titolo e data d'uscita lo fanno riconoscere. */
export const filmIds = ({
  key,
  title,
  released,
}: Pick<LibraryFilm, 'title' | 'released'> & { key?: string }): string[] => [
  ...(key ? [`#${key}`] : []),
  ...(title ? [`${title.toLowerCase()}|${released ?? ''}`] : []),
];

export const showId = (title: string): string => title.toLowerCase();

export const addSeen = (seen: SeenTitles, viewings: Viewing[]): void => {
  for (const viewing of viewings) {
    if (!viewing.episode) {
      filmIds(viewing).forEach((id) => seen.films.add(id));
      continue;
    }
    const id = showId(viewing.episode.show);
    const show = seen.shows.get(id) ?? { last: 0, episodes: new Set<string>() };
    show.last = Math.max(show.last, viewing.at);
    show.episodes.add(viewing.episode.code);
    seen.shows.set(id, show);
  }
};

export const isFilmSeen = (seen: SeenTitles, film: LibraryFilm): boolean =>
  filmIds(film).some((id) => seen.films.has(id));
