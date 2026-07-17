import type { PlexEnvironment } from '../config/environment';
import type {
  AvailabilityResult,
  PlexAvailability,
  PlexAvailabilityEntry,
  PlexContentType,
  PlexShowDetails,
} from '../domain/plex-availability';
import { PlexClient, PlexMetadata, PlexSection } from './plex-client';
import { PlexClientError } from './plex-client-error';

interface InventoryItem {
  ratingKey: string;
  addedAt?: Date;
  libraryId: string;
  libraryTitle: string;
}

interface Inventory {
  movie: Map<string, InventoryItem[]>;
  series: Map<string, InventoryItem[]>;
}

const toDate = (seconds?: number): Date | undefined => {
  if (typeof seconds !== 'number') {
    return undefined;
  }
  const date = new Date(seconds * 1_000);
  return Number.isNaN(date.valueOf()) ? undefined : date;
};

export const imdbIdFromMetadata = (metadata: PlexMetadata): string | undefined => {
  const guids = [...(metadata.Guid ?? []).map(({ id }) => id), metadata.guid];
  for (const guid of guids) {
    const match = guid?.match(/(?:^imdb|com\.plexapp\.agents\.imdb):\/\/(tt\d+)/i);
    if (match) {
      return match[1].toLowerCase();
    }
  }
  return undefined;
};

export const summarizeEpisodes = (episodes: PlexMetadata[]): PlexShowDetails => {
  const regular = episodes.filter(
    ({ parentIndex, index }) =>
      typeof parentIndex === 'number' && parentIndex > 0 && typeof index === 'number' && index >= 0
  );
  const latest = regular
    .toSorted((left, right) => left.parentIndex! - right.parentIndex! || left.index! - right.index!)
    .at(-1);
  return {
    kind: 'series',
    seasons: [...new Set(regular.map(({ parentIndex }) => parentIndex!))].toSorted((a, b) => a - b),
    specials: episodes.filter(({ parentIndex }) => parentIndex === 0).length,
    latestEpisode: latest
      ? { season: latest.parentIndex!, episode: latest.index!, addedAt: toDate(latest.addedAt) }
      : undefined,
  };
};

export class CachedPlexAvailability implements PlexAvailability {
  private cached?: { value: Inventory; expiresAt: number };
  private refreshPromise?: Promise<Inventory>;

  constructor(
    private readonly config: PlexEnvironment,
    private readonly client = new PlexClient(config),
    private readonly ttlMs = 10 * 60 * 1_000,
    private readonly now: () => number = Date.now
  ) {}

  async find(
    imdbId: string,
    type: PlexContentType,
    options?: { forceRefresh?: boolean }
  ): Promise<AvailabilityResult> {
    try {
      const inventory = await this.inventory(options?.forceRefresh === true);
      const matches = inventory[type].get(imdbId.toLowerCase()) ?? [];
      if (matches.length === 0) {
        return { status: 'absent' };
      }
      const entries = await Promise.all(matches.map((item) => this.entry(item, type)));
      return { status: 'present', entries };
    } catch (error) {
      return {
        status: 'unknown',
        reason: error instanceof PlexClientError ? error.reason : 'invalid-response',
      };
    }
  }

  private async inventory(forceRefresh: boolean): Promise<Inventory> {
    if (!forceRefresh && this.cached && this.cached.expiresAt > this.now()) {
      return this.cached.value;
    }
    if (!this.refreshPromise) {
      this.refreshPromise = this.refresh().finally(() => {
        this.refreshPromise = undefined;
      });
    }
    return this.refreshPromise;
  }

  private async refresh(): Promise<Inventory> {
    await this.client.verifyServer();
    const sections = await this.client.validateSections();
    const inventory: Inventory = { movie: new Map(), series: new Map() };
    const groups: [PlexContentType, string[]][] = [
      ['movie', this.config.movieLibraryIds],
      ['series', this.config.showLibraryIds],
    ];
    const jobs = groups.flatMap(([type, ids]) =>
      ids.map((id) => () => this.loadSection(inventory, sections, type, id))
    );
    await this.runWithConcurrency(jobs, 3);
    this.cached = { value: inventory, expiresAt: this.now() + this.ttlMs };
    return inventory;
  }

  private async loadSection(
    inventory: Inventory,
    sections: Map<string, PlexSection>,
    type: PlexContentType,
    libraryId: string
  ): Promise<void> {
    const items = await this.client.sectionItems(libraryId);
    for (const metadata of items) {
      const imdbId = imdbIdFromMetadata(metadata);
      if (!imdbId || !metadata.ratingKey) {
        continue;
      }
      const entry: InventoryItem = {
        ratingKey: metadata.ratingKey,
        addedAt: toDate(metadata.addedAt),
        libraryId,
        libraryTitle: sections.get(libraryId)?.title ?? libraryId,
      };
      inventory[type].set(imdbId, [...(inventory[type].get(imdbId) ?? []), entry]);
    }
  }

  private async entry(item: InventoryItem, type: PlexContentType): Promise<PlexAvailabilityEntry> {
    if (type === 'movie') {
      return {
        libraryId: item.libraryId,
        libraryTitle: item.libraryTitle,
        details: { kind: 'movie', addedAt: item.addedAt },
      };
    }
    return {
      libraryId: item.libraryId,
      libraryTitle: item.libraryTitle,
      details: summarizeEpisodes(await this.client.episodes(item.ratingKey)),
    };
  }

  private async runWithConcurrency(jobs: (() => Promise<void>)[], limit: number): Promise<void> {
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < jobs.length) {
        const job = jobs[next++];
        await job();
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  }
}
