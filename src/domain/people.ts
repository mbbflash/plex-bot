export interface Person {
  /** Il codice di Wikidata. */
  id: string;
  name: string;
  /** Che cosa fa, in poche parole; può mancare. */
  about: string;
  born?: string;
}

export interface PersonFilm {
  imdb: string;
  title: string;
  /** Il giorno della prima uscita, quando si conosce. */
  date?: string;
  directed: boolean;
  acted: boolean;
}

export interface Filmography {
  name: string;
  films: PersonFilm[];
}

/** Ciò che manca è solo ciò che è già uscito; un film su Plex si mostra comunque. */
export const splitByLibrary = (
  films: PersonFilm[],
  library: { has(imdb: string): boolean },
  today: string
) => ({
  owned: films.filter(({ imdb }) => library.has(imdb)),
  missing: films.filter(({ imdb, date }) => !library.has(imdb) && date && date <= today),
});
