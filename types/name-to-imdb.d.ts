declare module 'name-to-imdb' {
  interface NameToImdbOptions {
    name: string;
    type?: 'movie' | 'series';
    year?: number;
    providers?: string[];
  }

  interface NameToImdbMeta {
    id?: string;
    name?: string;
    year?: number;
    type?: string;
  }

  interface NameToImdbInfo {
    match?: string;
    isCached?: boolean;
    meta?: NameToImdbMeta;
  }

  type NameToImdbCallback = (
    err: Error | null,
    res: string | null | undefined,
    inf?: NameToImdbInfo
  ) => void;

  function nameToImdb(input: NameToImdbOptions | string, callback: NameToImdbCallback): void;

  export = nameToImdb;
}
