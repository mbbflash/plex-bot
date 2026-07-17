import type { PlexFailureReason } from '../domain/plex-availability';

export class PlexClientError extends Error {
  constructor(public readonly reason: PlexFailureReason) {
    super(`Plex request failed (${reason})`);
    this.name = 'PlexClientError';
  }
}
