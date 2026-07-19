import type { PlexFailureReason } from '../domain/plex-availability';

export type PlexEndpointOrigin = 'direct' | 'relay' | 'static';

export interface ResolvedPlexEndpoint {
  baseUrl: string;
  origin: PlexEndpointOrigin;
}

export interface PlexEndpointResolver {
  resolve(signal?: AbortSignal): Promise<ResolvedPlexEndpoint>;
  invalidate(endpoint: ResolvedPlexEndpoint, reason: PlexFailureReason): void;
}

export interface PlexEndpointDiagnostic {
  action: 'resolved' | 'invalidated' | 'failed';
  durationMs: number;
  origin?: PlexEndpointOrigin;
  reason?: PlexFailureReason;
}
