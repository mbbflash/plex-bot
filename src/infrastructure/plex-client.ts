import type { PlexEnvironment } from '../config/environment';
import { isTimeoutError, PlexClientError } from './plex-client-error';
import { CachedPlexEndpointResolver } from './plex-endpoint-resolver';
import type { PlexEndpointResolver, ResolvedPlexEndpoint } from './plex-endpoint';
import { PlexResourceClient } from './plex-resource-client';
import { boundedText } from './bounded-body';
import { globalFetch } from './global-fetch';
import type { InventoryStorage } from './plex-inventory';
import type { MediaContainer, PlexMetadata, PlexResponse, PlexSection } from './plex-types';

export type { PlexMetadata, PlexSection } from './plex-types';

type Fetch = typeof fetch;

interface PlexClientOptions {
  timeoutMs?: number;
  probeTimeoutMs?: readonly [first: number, second: number];
  resolver?: PlexEndpointResolver;
  /** Dove tenere l'ultimo indirizzo conosciuto del server. */
  addressStorage?: InventoryStorage;
}

interface PlexRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Il controllo dello stato aspetta plex.tv più di una ricerca, che ha qualcuno davanti. */
const PROBE_DISCOVERY_MS = 2_000;
/** Pagine più grandi fanno meno richieste: Cloudflare Free ne ammette 50 per operazione. */
const PAGE_SIZE = 300;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_ITEMS = 50_000;
/** L'inventario usa solo ID, titolo e data: il resto costerebbe rete e tempo di lettura. */
const lightItems = {
  excludeFields: 'summary,tagline',
  excludeElements: 'Media,Genre,Country,Collection,Director,Writer,Producer,Role',
};

export class PlexClient {
  private verifiedBaseUrl?: string;
  private readonly resolver: PlexEndpointResolver;
  private readonly timeoutMs: number;
  private readonly probeTimeoutMs: readonly [first: number, second: number];

  constructor(
    private readonly config: PlexEnvironment,
    private readonly fetcher: Fetch = globalFetch,
    options: PlexClientOptions = {}
  ) {
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.probeTimeoutMs = options.probeTimeoutMs ?? [2_500, 3_000];
    this.resolver =
      options.resolver ??
      new CachedPlexEndpointResolver(
        config,
        new PlexResourceClient(config.discoveryToken, fetcher, Math.min(this.timeoutMs, 1_000)),
        { storage: options.addressStorage }
      );
  }

  async verifyServer(signal?: AbortSignal): Promise<void> {
    await this.withServer(async () => undefined, signal);
  }

  /** Esegue sempre una nuova verifica HTTP, pur riusando un endpoint ancora valido. */
  async probeServer(signal?: AbortSignal): Promise<void> {
    await this.withServer(
      async (endpoint, attempt) => {
        await this.verifyEndpoint(endpoint, signal, this.probeTimeoutMs[attempt]);
      },
      signal,
      { verify: false, discoveryMs: PROBE_DISCOVERY_MS }
    );
  }

  async validateSections(signal?: AbortSignal): Promise<Map<string, PlexSection>> {
    const container = await this.withServer(
      (endpoint) => this.request<PlexMetadata>(endpoint, '/library/sections', {}, { signal }),
      signal
    );
    const sections = new Map((container.Directory ?? []).map((section) => [section.key!, section]));
    this.validateSectionGroup(sections, this.config.movieLibraryIds, 'movie');
    this.validateSectionGroup(sections, this.config.showLibraryIds, 'show');
    return sections;
  }

  async sectionItems(sectionId: string, signal?: AbortSignal): Promise<PlexMetadata[]> {
    return this.paginate(
      `/library/sections/${encodeURIComponent(sectionId)}/all`,
      { includeGuids: '1', ...lightItems },
      signal
    );
  }

  /** Tutte le stagioni di una libreria di serie; per Plex il tipo 3 è la stagione. */
  async sectionSeasons(sectionId: string, signal?: AbortSignal): Promise<PlexMetadata[]> {
    return this.paginate(
      `/library/sections/${encodeURIComponent(sectionId)}/all`,
      { type: '3', ...lightItems },
      signal
    );
  }

  /** Come `sectionItems`, ma con il peso dei file. */
  async sectionFilms(sectionId: string, signal?: AbortSignal): Promise<PlexMetadata[]> {
    return this.paginate(
      `/library/sections/${encodeURIComponent(sectionId)}/all`,
      {
        includeGuids: '1',
        ...lightItems,
        excludeElements: lightItems.excludeElements.replace('Media,', ''),
      },
      signal
    );
  }

  /** Una sola lettura, per ciò che non appartiene a una libreria. */
  async read(
    path: string,
    query: Record<string, string>,
    options: PlexRequestOptions
  ): Promise<MediaContainer<PlexMetadata>> {
    return this.withServer(
      (endpoint) => this.request<PlexMetadata>(endpoint, path, query, options),
      options.signal
    );
  }

  async searchSection(
    sectionId: string,
    title: string,
    signal?: AbortSignal
  ): Promise<PlexMetadata[]> {
    return this.paginate(
      `/library/sections/${encodeURIComponent(sectionId)}/all`,
      { includeGuids: '1', title },
      signal
    );
  }

  async episodes(ratingKey: string, signal?: AbortSignal): Promise<PlexMetadata[]> {
    return this.paginate(
      `/library/metadata/${encodeURIComponent(ratingKey)}/grandchildren`,
      {},
      signal
    );
  }

  private async paginate(
    path: string,
    query: Record<string, string> = {},
    signal?: AbortSignal
  ): Promise<PlexMetadata[]> {
    const items: PlexMetadata[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore) {
      const page = await this.withServer(
        (endpoint) =>
          this.request<PlexMetadata>(
            endpoint,
            path,
            {
              ...query,
              'X-Plex-Container-Start': String(offset),
              'X-Plex-Container-Size': String(PAGE_SIZE),
            },
            { signal }
          ),
        signal
      );
      const pageItems = page.Metadata ?? [];
      items.push(...pageItems);
      if (items.length > MAX_ITEMS) {
        throw new PlexClientError('invalid-response');
      }
      const size = page.size ?? pageItems.length;
      const nextOffset = (page.offset ?? offset) + size;
      const total = page.totalSize ?? items.length;
      if (size <= 0 || nextOffset >= total) {
        hasMore = false;
      } else {
        offset = nextOffset;
      }
    }
    return items;
  }

  private validateSectionGroup(
    sections: Map<string, PlexSection>,
    ids: string[],
    expectedType: 'movie' | 'show'
  ): void {
    if (ids.some((id) => sections.get(id)?.type !== expectedType)) {
      throw new PlexClientError('invalid-library');
    }
  }

  private async withServer<T>(
    operation: (endpoint: ResolvedPlexEndpoint, attempt: 0 | 1) => Promise<T>,
    signal?: AbortSignal,
    { verify = true, discoveryMs }: { verify?: boolean; discoveryMs?: number } = {}
  ): Promise<T> {
    for (const attempt of [0, 1] as const) {
      let endpoint: ResolvedPlexEndpoint | undefined;
      try {
        endpoint = await this.resolver.resolve(signal, discoveryMs);
        if (verify) {
          await this.ensureVerified(endpoint, signal);
        }
        return await operation(endpoint, attempt);
      } catch (error) {
        const retry = endpoint
          ? this.invalidateFailedEndpoint(endpoint, error)
          : error instanceof PlexClientError && ['timeout', 'network'].includes(error.reason);
        if (attempt !== 0 || signal?.aborted || !retry) {
          throw error;
        }
      }
    }
    throw new PlexClientError('network');
  }

  private invalidateFailedEndpoint(endpoint: ResolvedPlexEndpoint, error: unknown): boolean {
    if (!(error instanceof PlexClientError) || !error.endpointFailure) {
      return false;
    }
    this.resolver.invalidate(endpoint, error.reason);
    if (this.verifiedBaseUrl === endpoint.baseUrl) {
      this.verifiedBaseUrl = undefined;
    }
    return true;
  }

  private async ensureVerified(
    endpoint: ResolvedPlexEndpoint,
    signal?: AbortSignal
  ): Promise<void> {
    if (this.verifiedBaseUrl === endpoint.baseUrl) {
      return;
    }
    await this.verifyEndpoint(endpoint, signal);
  }

  private async verifyEndpoint(
    endpoint: ResolvedPlexEndpoint,
    signal?: AbortSignal,
    timeoutMs = this.timeoutMs
  ): Promise<void> {
    const response = await this.request<PlexMetadata>(endpoint, '/', {}, { signal, timeoutMs });
    if (response.machineIdentifier !== this.config.machineId) {
      throw new PlexClientError('server-mismatch');
    }
    this.verifiedBaseUrl = endpoint.baseUrl;
  }

  private async request<T>(
    endpoint: ResolvedPlexEndpoint,
    path: string,
    query: Record<string, string> = {},
    options: PlexRequestOptions = {}
  ): Promise<MediaContainer<T>> {
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    const url = new URL(path, `${endpoint.baseUrl}/`);
    for (const [name, value] of Object.entries(query)) {
      url.searchParams.set(name, value);
    }
    try {
      const response = await this.fetcher(url, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'X-Plex-Token': this.config.token,
          'X-Plex-Client-Identifier': 'plex-request-bot',
          'X-Plex-Product': 'Plex Request Bot',
        },
        signal: options.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
          : AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new PlexClientError('http', response.status >= 500);
      }
      let body: PlexResponse<T>;
      try {
        body = JSON.parse(await boundedText(response, MAX_RESPONSE_BYTES)) as PlexResponse<T>;
      } catch (error) {
        if (isTimeoutError(error)) {
          throw error;
        }
        throw new PlexClientError('invalid-response');
      }
      if (!body.MediaContainer || typeof body.MediaContainer !== 'object') {
        throw new PlexClientError('invalid-response');
      }
      return body.MediaContainer;
    } catch (error) {
      if (error instanceof PlexClientError) {
        throw error;
      }
      throw new PlexClientError(isTimeoutError(error) ? 'timeout' : 'network', true);
    }
  }
}
