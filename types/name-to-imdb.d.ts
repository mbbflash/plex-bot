declare module 'name-to-imdb' {
  interface NameToImdbOptions {
    name: string;
    type?: 'movie' | 'series';
    year?: number;
    providers?: string[];
  }

  type NameToImdbCallback = (
    err: Error | null,
    res: string | null | undefined,
    inf?: unknown
  ) => void;

  function nameToImdb(input: NameToImdbOptions | string, callback: NameToImdbCallback): void;

  export = nameToImdb;
}
