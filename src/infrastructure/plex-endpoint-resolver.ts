import type { PlexEnvironment } from '../config/environment';
import type { PlexFailureReason } from '../domain/plex-availability';
import { PlexClientError } from './plex-client-error';
import type {
  PlexEndpointDiagnostic,
  PlexEndpointOrigin,
  PlexEndpointResolver,
  ResolvedPlexEndpoint,
} from './plex-endpoint';
import {
  PlexResourceClient,
  PlexResourceConnection,
  PlexResourceSource,
} from './plex-resource-client';

interface ResolverOptions {
  ttlMs?: number;
  now?: () => number;
  log?: (event: PlexEndpointDiagnostic) => void;
}

const defaultLogger = (event: PlexEndpointDiagnostic): void => {
  console.info('Plex endpoint', event);
};

const enabled = (value: PlexResourceConnection['local']): boolean =>
  value === true || value === 1 || value === '1' || value === 'true';

const plexHost = (hostname: string): boolean => {
  const normalized = hostname.toLowerCase();
  return normalized === 'plex.direct' || normalized.endsWith('.plex.direct');
};

const candidate = (
  connection: PlexResourceConnection,
  allowRelay: boolean
): ResolvedPlexEndpoint | undefined => {
  if (connection.protocol !== 'https' || enabled(connection.local)) {
    return undefined;
  }
  const origin: PlexEndpointOrigin = enabled(connection.relay) ? 'relay' : 'direct';
  if (origin === 'relay' && !allowRelay) {
    return undefined;
  }
  try {
    const url = new URL(connection.uri ?? '');
    if (url.protocol !== 'https:' || url.username || url.password || !plexHost(url.hostname)) {
      return undefined;
    }
    return { baseUrl: url.toString().replace(/\/$/, ''), origin };
  } catch {
    return undefined;
  }
};

export class CachedPlexEndpointResolver implements PlexEndpointResolver {
  private cached?: { endpoint: ResolvedPlexEndpoint; expiresAt: number };
  private pending?: Promise<ResolvedPlexEndpoint>;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly log: (event: PlexEndpointDiagnostic) => void;

  constructor(
    private readonly config: PlexEnvironment,
    private readonly resources: PlexResourceSource = new PlexResourceClient(config.discoveryToken),
    options: ResolverOptions = {}
  ) {
    this.ttlMs = options.ttlMs ?? 5 * 60_000;
    this.now = options.now ?? Date.now;
    this.log = options.log ?? defaultLogger;
  }

  async resolve(signal?: AbortSignal): Promise<ResolvedPlexEndpoint> {
    const startedAt = this.now();
    if (this.cached && this.cached.expiresAt > startedAt) {
      return this.cached.endpoint;
    }
    if (!this.pending) {
      this.pending = this.discover(signal, startedAt).finally(() => {
        this.pending = undefined;
      });
    }
    return this.pending;
  }

  invalidate(endpoint: ResolvedPlexEndpoint, reason: PlexFailureReason): void {
    if (this.cached?.endpoint.baseUrl === endpoint.baseUrl) {
      this.cached = undefined;
    }
    this.log({ action: 'invalidated', origin: endpoint.origin, reason, durationMs: 0 });
  }

  private async discover(signal: AbortSignal | undefined, startedAt: number) {
    try {
      const connections = await this.resources.connections(this.config.machineId, signal);
      const candidates = connections
        .map((connection) => candidate(connection, this.config.allowRelay))
        .filter((value): value is ResolvedPlexEndpoint => Boolean(value))
        .toSorted(
          (left, right) => Number(left.origin === 'relay') - Number(right.origin === 'relay')
        );
      const selected = candidates[0] ?? this.staticFallback();
      if (!selected) {
        throw new PlexClientError('invalid-response');
      }
      return this.remember(selected, startedAt);
    } catch (error) {
      const fallback = this.staticFallback();
      if (fallback) {
        return this.remember(fallback, startedAt);
      }
      const reason = error instanceof PlexClientError ? error.reason : 'invalid-response';
      this.log({ action: 'failed', reason, durationMs: this.now() - startedAt });
      throw error instanceof PlexClientError ? error : new PlexClientError(reason);
    }
  }

  private staticFallback(): ResolvedPlexEndpoint | undefined {
    return this.config.baseUrl ? { baseUrl: this.config.baseUrl, origin: 'static' } : undefined;
  }

  private remember(endpoint: ResolvedPlexEndpoint, startedAt: number): ResolvedPlexEndpoint {
    this.cached = { endpoint, expiresAt: this.now() + this.ttlMs };
    this.log({ action: 'resolved', origin: endpoint.origin, durationMs: this.now() - startedAt });
    return endpoint;
  }
}
