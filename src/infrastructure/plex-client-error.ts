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

/** Riconosce le interruzioni dovute a un `AbortSignal` scaduto o annullato. */
export const isTimeoutError = (error: unknown): boolean =>
  error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name);
