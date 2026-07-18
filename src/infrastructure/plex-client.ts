import type { PlexEnvironment } from '../config/environment';
import { PlexClientError } from './plex-client-error';

export interface PlexGuid {
  id?: string;
}

export interface PlexMetadata {
  ratingKey?: string;
  title?: string;
  addedAt?: number;
  parentIndex?: number;
  index?: number;
  guid?: string;
  Guid?: PlexGuid[];
}

interface MediaContainer<T> {
  machineIdentifier?: string;
  offset?: number;
  size?: number;
  totalSize?: number;
  Metadata?: T[];
  Directory?: PlexSection[];
}

interface PlexResponse<T> {
  MediaContainer?: MediaContainer<T>;
}

export interface PlexSection {
  key?: string;
  title?: string;
  type?: string;
}

type Fetch = typeof fetch;

export class PlexClient {
  private verified = false;

  constructor(
    private readonly config: PlexEnvironment,
    private readonly fetcher: Fetch = fetch,
    private readonly timeoutMs = 5_000
  ) {}

  async verifyServer(signal?: AbortSignal): Promise<void> {
    const response = await this.get<PlexMetadata>('/', false, {}, signal);
    if (response.machineIdentifier !== this.config.machineId) {
      this.verified = false;
      throw new PlexClientError('server-mismatch');
    }
    this.verified = true;
  }

  async validateSections(signal?: AbortSignal): Promise<Map<string, PlexSection>> {
    await this.ensureVerified(signal);
    const container = await this.get<PlexMetadata>('/library/sections', true, {}, signal);
    const sections = new Map((container.Directory ?? []).map((section) => [section.key!, section]));
    this.validateSectionGroup(sections, this.config.movieLibraryIds, 'movie');
    this.validateSectionGroup(sections, this.config.showLibraryIds, 'show');
    return sections;
  }

  async sectionItems(sectionId: string, signal?: AbortSignal): Promise<PlexMetadata[]> {
    return this.paginate(
      `/library/sections/${encodeURIComponent(sectionId)}/all`,
      { includeGuids: '1' },
      signal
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
    await this.ensureVerified(signal);
    const items: PlexMetadata[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore) {
      const page = await this.get<PlexMetadata>(
        path,
        true,
        {
          ...query,
          'X-Plex-Container-Start': String(offset),
          'X-Plex-Container-Size': '100',
        },
        signal
      );
      const pageItems = page.Metadata ?? [];
      items.push(...pageItems);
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

  private async ensureVerified(signal?: AbortSignal): Promise<void> {
    if (!this.verified) {
      await this.verifyServer(signal);
    }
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

  private async get<T>(
    path: string,
    requireVerified = true,
    query: Record<string, string> = {},
    signal?: AbortSignal
  ): Promise<MediaContainer<T>> {
    if (requireVerified && !this.verified) {
      throw new PlexClientError('server-mismatch');
    }
    const url = new URL(path, `${this.config.baseUrl}/`);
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
          'X-Plex-Product': 'Matflix Request Bot',
        },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
          : AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw new PlexClientError('http');
      }
      let body: PlexResponse<T>;
      try {
        body = (await response.json()) as PlexResponse<T>;
      } catch {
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
      const reason =
        error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name)
          ? 'timeout'
          : 'network';
      throw new PlexClientError(reason);
    }
  }
}
