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

type AvailabilityPath = 'fast' | 'inventory' | 'recent' | 'cooldown';

export interface PlexAvailabilityPolicy {
  budgetMs: number;
  cooldownMs: number;
  resultTtlMs: number;
}

export interface PlexAvailabilityDiagnostic {
  path: AvailabilityPath;
  status: AvailabilityResult['status'];
  durationMs: number;
  reason?: string;
}

interface CachedPlexAvailabilityOptions {
  ttlMs?: number;
  now?: () => number;
  policy?: Partial<PlexAvailabilityPolicy>;
  log?: (event: PlexAvailabilityDiagnostic) => void;
}

const defaultPolicy: PlexAvailabilityPolicy = {
  budgetMs: 5_000,
  cooldownMs: 60_000,
  resultTtlMs: 2 * 60_000,
};

const defaultLogger = (event: PlexAvailabilityDiagnostic): void => {
  console.info('Plex availability', event);
};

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
  const grouped = new Map<number, PlexMetadata[]>();
  for (const episode of episodes) {
    if (typeof episode.parentIndex === 'number' && episode.parentIndex >= 0) {
      grouped.set(episode.parentIndex, [...(grouped.get(episode.parentIndex) ?? []), episode]);
    }
  }
  const seasonProgress = [...grouped.entries()]
    .map(([season, candidates]) => {
      const numbered = candidates.filter(({ index }) => typeof index === 'number' && index >= 0);
      const latest = numbered.toSorted((left, right) => left.index! - right.index!).at(-1);
      return {
        season,
        episodeCount: numbered.length,
        episodes: [...new Set(numbered.map(({ index }) => index!))].toSorted((a, b) => a - b),
        latestEpisode: latest
          ? { episode: latest.index!, addedAt: toDate(latest.addedAt) }
          : undefined,
      };
    })
    .toSorted((left, right) => left.season - right.season);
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
    seasonProgress,
    latestEpisode: latest
      ? { season: latest.parentIndex!, episode: latest.index!, addedAt: toDate(latest.addedAt) }
      : undefined,
  };
};

export class CachedPlexAvailability implements PlexAvailability {
  private cached?: { value: Inventory; expiresAt: number };
  private refreshPromise?: Promise<Inventory>;
  private unavailable?: { until: number; reason: AvailabilityResult & { status: 'unknown' } };
  private readonly results = new Map<string, { value: AvailabilityResult; expiresAt: number }>();
  private readonly policy: PlexAvailabilityPolicy;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly log: (event: PlexAvailabilityDiagnostic) => void;

  constructor(
    private readonly config: PlexEnvironment,
    private readonly client = new PlexClient(config),
    options: CachedPlexAvailabilityOptions = {}
  ) {
    this.ttlMs = options.ttlMs ?? 10 * 60 * 1_000;
    this.now = options.now ?? Date.now;
    this.policy = { ...defaultPolicy, ...options.policy };
    this.log = options.log ?? defaultLogger;
  }

  async find(
    imdbId: string,
    type: PlexContentType,
    options?: { forceRefresh?: boolean; skipRecent?: boolean; title?: string }
  ): Promise<AvailabilityResult> {
    const startedAt = this.now();
    const key = `${type}:${imdbId.toLowerCase()}`;
    const recent = this.results.get(key);
    if (!options?.forceRefresh && !options?.skipRecent && recent && recent.expiresAt > startedAt) {
      return this.report(recent.value, 'recent', startedAt);
    }
    if (this.unavailable && this.unavailable.until > startedAt) {
      return this.report(this.unavailable.reason, 'cooldown', startedAt);
    }
    const signal = AbortSignal.timeout(this.policy.budgetMs);
    let path: AvailabilityPath = options?.title ? 'fast' : 'inventory';
    try {
      const quick = options?.title
        ? await this.fastMatches(imdbId, options.title, type, signal)
        : [];
      path = quick.length > 0 ? 'fast' : 'inventory';
      const matches =
        quick.length > 0
          ? quick
          : ((await this.inventory(options?.forceRefresh === true, signal))[type].get(
              imdbId.toLowerCase()
            ) ?? []);
      const result: AvailabilityResult =
        matches.length === 0
          ? { status: 'absent' }
          : {
              status: 'present',
              entries: await Promise.all(matches.map((item) => this.entry(item, type, signal))),
            };
      this.unavailable = undefined;
      this.results.set(key, { value: result, expiresAt: this.now() + this.policy.resultTtlMs });
      return this.report(result, path, startedAt);
    } catch (error) {
      const result: AvailabilityResult & { status: 'unknown' } = {
        status: 'unknown',
        reason:
          error instanceof PlexClientError
            ? error.reason
            : error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name)
              ? 'timeout'
              : 'invalid-response',
      };
      this.unavailable = { until: this.now() + this.policy.cooldownMs, reason: result };
      return this.report(result, path, startedAt);
    }
  }

  private async fastMatches(
    imdbId: string,
    title: string,
    type: PlexContentType,
    signal: AbortSignal
  ): Promise<InventoryItem[]> {
    await this.client.verifyServer(signal);
    const sections = await this.client.validateSections(signal);
    const ids = type === 'movie' ? this.config.movieLibraryIds : this.config.showLibraryIds;
    const matches: InventoryItem[] = [];
    const jobs = ids.map((libraryId) => async () => {
      const items = await this.client.searchSection(libraryId, title, signal);
      for (const metadata of items) {
        if (imdbIdFromMetadata(metadata) === imdbId.toLowerCase()) {
          const item = this.inventoryItem(metadata, libraryId, sections);
          if (item) {
            matches.push(item);
          }
        }
      }
    });
    await this.runWithConcurrency(jobs, 3);
    return matches;
  }

  private async inventory(forceRefresh: boolean, signal: AbortSignal): Promise<Inventory> {
    if (!forceRefresh && this.cached && this.cached.expiresAt > this.now()) {
      return this.cached.value;
    }
    if (!this.refreshPromise) {
      this.refreshPromise = this.refresh(signal).finally(() => {
        this.refreshPromise = undefined;
      });
    }
    return this.refreshPromise;
  }

  private async refresh(signal: AbortSignal): Promise<Inventory> {
    await this.client.verifyServer(signal);
    const sections = await this.client.validateSections(signal);
    const inventory: Inventory = { movie: new Map(), series: new Map() };
    const groups: [PlexContentType, string[]][] = [
      ['movie', this.config.movieLibraryIds],
      ['series', this.config.showLibraryIds],
    ];
    const jobs = groups.flatMap(([type, ids]) =>
      ids.map((id) => () => this.loadSection({ inventory, sections, type, signal }, id))
    );
    await this.runWithConcurrency(jobs, 3);
    this.cached = { value: inventory, expiresAt: this.now() + this.ttlMs };
    return inventory;
  }

  private async loadSection(
    context: {
      inventory: Inventory;
      sections: Map<string, PlexSection>;
      type: PlexContentType;
      signal: AbortSignal;
    },
    libraryId: string
  ): Promise<void> {
    const { inventory, sections, type, signal } = context;
    const items = await this.client.sectionItems(libraryId, signal);
    for (const metadata of items) {
      const imdbId = imdbIdFromMetadata(metadata);
      const entry = this.inventoryItem(metadata, libraryId, sections);
      if (!imdbId || !entry) {
        continue;
      }
      inventory[type].set(imdbId, [...(inventory[type].get(imdbId) ?? []), entry]);
    }
  }

  private inventoryItem(
    metadata: PlexMetadata,
    libraryId: string,
    sections: Map<string, PlexSection>
  ): InventoryItem | undefined {
    if (!metadata.ratingKey) {
      return undefined;
    }
    return {
      ratingKey: metadata.ratingKey,
      addedAt: toDate(metadata.addedAt),
      libraryId,
      libraryTitle: sections.get(libraryId)?.title ?? libraryId,
    };
  }

  private async entry(
    item: InventoryItem,
    type: PlexContentType,
    signal: AbortSignal
  ): Promise<PlexAvailabilityEntry> {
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
      details: summarizeEpisodes(await this.client.episodes(item.ratingKey, signal)),
    };
  }

  private report(
    result: AvailabilityResult,
    path: AvailabilityPath,
    startedAt: number
  ): AvailabilityResult {
    this.log({
      path,
      status: result.status,
      durationMs: Math.max(0, this.now() - startedAt),
      ...(result.status === 'unknown' ? { reason: result.reason } : {}),
    });
    return result;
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
