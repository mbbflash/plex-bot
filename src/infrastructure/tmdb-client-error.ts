export class TmdbClientError extends Error {
  constructor() {
    super('TMDB metadata is unavailable.');
    this.name = 'TmdbClientError';
  }
}
