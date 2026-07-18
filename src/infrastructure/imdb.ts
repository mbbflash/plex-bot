import nameToImdb from 'name-to-imdb';

export type ContentType = 'movie' | 'series';
export type FindContent = (name: string, type: ContentType) => Promise<string | undefined>;

/** Converte l'API callback-based di name-to-imdb in una Promise usabile dagli handler. */
export const findContent: FindContent = (name, type) =>
  new Promise((resolve) => {
    nameToImdb({ name, type, providers: ['imdbFind', 'metadata'] }, (_error, result) => {
      // La libreria usa sia error sia risultato vuoto per indicare "nessuna corrispondenza".
      resolve(result ?? undefined);
    });
  });
