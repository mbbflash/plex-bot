import type { PlexFailureReason } from '../domain/plex-availability';

export class PlexClientError extends Error {
  constructor(
    public readonly reason: PlexFailureReason,
    public readonly endpointFailure = false
  ) {
    super(`Plex request failed (${reason})`);
    this.name = 'PlexClientError';
  }
}
