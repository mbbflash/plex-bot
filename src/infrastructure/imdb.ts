import nameToImdb from 'name-to-imdb';

export type ContentType = 'movie' | 'series';
export type FindContent = (name: string, type: ContentType) => Promise<string | undefined>;

export const findContent: FindContent = (name, type) =>
  new Promise((resolve) => {
    nameToImdb({ name, type, providers: ['imdbFind', 'metadata'] }, (_error, result) => {
      resolve(result ?? undefined);
    });
  });
