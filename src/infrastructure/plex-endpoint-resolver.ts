import type { PlexEnvironment } from '../config/environment';
import type { PlexFailureReason } from '../domain/plex-availability';
import { PlexClientError } from './plex-client-error';
import type { InventoryStorage } from './plex-inventory';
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
  /** Dove tenere l'ultimo indirizzo dato da plex.tv: il processo si ferma tra un controllo e l'altro. */
  storage?: InventoryStorage;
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
  private readonly storage?: InventoryStorage;

  constructor(
    private readonly config: PlexEnvironment,
    private readonly resources: PlexResourceSource = new PlexResourceClient(config.discoveryToken),
    options: ResolverOptions = {}
  ) {
    this.ttlMs = options.ttlMs ?? 5 * 60_000;
    this.now = options.now ?? Date.now;
    this.log = options.log ?? defaultLogger;
    this.storage = options.storage;
  }

  async resolve(signal?: AbortSignal, timeoutMs?: number): Promise<ResolvedPlexEndpoint> {
    const startedAt = this.now();
    if (this.cached && this.cached.expiresAt > startedAt) {
      return this.cached.endpoint;
    }
    if (!this.pending) {
      this.pending = this.discover(signal, startedAt, timeoutMs).finally(() => {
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

  private async discover(signal: AbortSignal | undefined, startedAt: number, timeoutMs?: number) {
    try {
      const connections = await this.resources.connections(
        this.config.machineId,
        signal,
        timeoutMs
      );
      const candidates = connections
        .map((connection) => candidate(connection, this.config.allowRelay))
        .filter((value): value is ResolvedPlexEndpoint => Boolean(value))
        .toSorted(
          (left, right) => Number(left.origin === 'relay') - Number(right.origin === 'relay')
        );
      if (candidates[0]) {
        this.save(candidates[0]);
      }
      const selected = candidates[0] ?? this.fallback();
      if (!selected) {
        throw new PlexClientError('invalid-response');
      }
      return this.remember(selected, startedAt);
    } catch (error) {
      const reason = error instanceof PlexClientError ? error.reason : 'invalid-response';
      const fallback = this.fallback();
      if (fallback) {
        return this.remember(fallback, startedAt, reason);
      }
      this.log({ action: 'failed', reason, durationMs: this.now() - startedAt });
      throw error instanceof PlexClientError ? error : new PlexClientError(reason);
    }
  }

  private fallback(): ResolvedPlexEndpoint | undefined {
    return this.saved() ?? this.staticFallback();
  }

  private saved(): ResolvedPlexEndpoint | undefined {
    try {
      const saved = JSON.parse(this.storage?.load() ?? 'null') as
        ({ machineId: string } & PlexResourceConnection) | null;
      const endpoint =
        saved?.machineId === this.config.machineId
          ? candidate({ ...saved, protocol: 'https' }, this.config.allowRelay)
          : undefined;
      return endpoint && { ...endpoint, origin: 'saved' };
    } catch {
      return undefined;
    }
  }

  private save({ baseUrl, origin }: ResolvedPlexEndpoint): void {
    try {
      const value = JSON.stringify({
        machineId: this.config.machineId,
        uri: baseUrl,
        relay: origin === 'relay',
      });
      if (this.storage && this.storage.load() !== value) {
        this.storage.save(value);
      }
    } catch {
      // Serve solo quando plex.tv non risponde; adesso l'indirizzo c'è.
      console.warn('Plex endpoint not saved');
    }
  }

  private staticFallback(): ResolvedPlexEndpoint | undefined {
    return this.config.baseUrl ? { baseUrl: this.config.baseUrl, origin: 'static' } : undefined;
  }

  private remember(
    endpoint: ResolvedPlexEndpoint,
    startedAt: number,
    reason?: PlexFailureReason
  ): ResolvedPlexEndpoint {
    this.cached = { endpoint, expiresAt: this.now() + this.ttlMs };
    this.log({
      action: 'resolved',
      origin: endpoint.origin,
      durationMs: this.now() - startedAt,
      ...(reason && { reason }),
    });
    return endpoint;
  }
}
