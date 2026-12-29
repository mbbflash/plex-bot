import type { PlexFailureReason } from '../domain/plex-availability';

export type PlexEndpointOrigin = 'direct' | 'relay' | 'static' | 'saved';

export interface ResolvedPlexEndpoint {
  baseUrl: string;
  origin: PlexEndpointOrigin;
}

export interface PlexEndpointResolver {
  /** `timeoutMs` è quanto aspettare plex.tv, se chi chiama può aspettare più del solito. */
  resolve(signal?: AbortSignal, timeoutMs?: number): Promise<ResolvedPlexEndpoint>;
  invalidate(endpoint: ResolvedPlexEndpoint, reason: PlexFailureReason): void;
}

export interface PlexEndpointDiagnostic {
  action: 'resolved' | 'invalidated' | 'failed';
  durationMs: number;
  origin?: PlexEndpointOrigin;
  reason?: PlexFailureReason;
}
