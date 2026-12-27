import { runWithConcurrency } from '../domain/concurrency';
import { ExpiringCache } from '../domain/expiring-cache';
import type { PlexEnvironment } from '../config/environment';
import type { ContentType } from '../domain/content-type';
import type {
  AvailabilityResult,
  PlexAvailability,
  PlexAvailabilityEntry,
  PlexCheckOptions,
} from '../domain/plex-availability';
import {
  AvailabilityPath,
  CachedPlexAvailabilityOptions,
  CheckTrace,
  defaultLogger,
  defaultPolicy,
  defaultRefreshLogger,
  failureReason,
  PlexAvailabilityDiagnostic,
  PlexAvailabilityPolicy,
  PlexInventoryRefreshDiagnostic,
  untilAborted,
} from './plex-availability-policy';
import { PlexClient, PlexMetadata, PlexSection } from './plex-client';
import { PlexClientError } from './plex-client-error';
import {
  inventoryItem,
  inventorySource,
  loadInventory,
  saveInventory,
  type Inventory,
  type InventoryItem,
  type InventoryStorage,
  type TimedInventory,
} from './plex-inventory';
import { imdbIdFromMetadata, summarizeEpisodes } from './plex-metadata';

export { imdbIdFromMetadata, summarizeEpisodes } from './plex-metadata';

export class CachedPlexAvailability implements PlexAvailability {
  private cached?: TimedInventory;
  private readonly storage?: InventoryStorage;
  private refreshPromise?: Promise<Inventory>;
  private unavailable?: { until: number; reason: AvailabilityResult & { status: 'unknown' } };
  private readonly results = new ExpiringCache<AvailabilityResult>(256, () => this.now());
  private readonly policy: PlexAvailabilityPolicy;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly log: (event: PlexAvailabilityDiagnostic) => void;
  private readonly logRefresh: (event: PlexInventoryRefreshDiagnostic) => void;

  constructor(
    private readonly config: PlexEnvironment,
    private readonly client = new PlexClient(config),
    options: CachedPlexAvailabilityOptions = {}
  ) {
    this.storage = options.storage;
    this.ttlMs = options.ttlMs ?? 24 * 60 * 60_000;
    this.now = options.now ?? Date.now;
    this.policy = { ...defaultPolicy, ...options.policy };
    this.log = options.log ?? defaultLogger;
    this.logRefresh = options.logRefresh ?? defaultRefreshLogger;
  }

  async refresh(): Promise<void> {
    // L'esito è già nei log e nella pausa dopo un errore.
    await (this.refreshPromise ?? this.startRefresh()).catch(() => {});
  }

  async find(
    imdbId: string,
    type: ContentType,
    options?: PlexCheckOptions
  ): Promise<AvailabilityResult> {
    const startedAt = this.now();
    const trace: CheckTrace = { awaitedRefresh: false };
    const key = `${type}:${imdbId.toLowerCase()}`;
    const recent = this.results.get(key);
    if (!options?.forceRefresh && !options?.skipRecent && recent) {
      return this.report(recent, 'recent', startedAt, trace);
    }
    if (this.unavailable && this.unavailable.until > startedAt) {
      return this.report(this.unavailable.reason, 'cooldown', startedAt, trace);
    }
    const signal = AbortSignal.timeout(this.policy.budgetMs);
    let path: AvailabilityPath = options?.title ? 'fast' : 'inventory';
    let readingTitle = false;
    try {
      const quick = options?.title
        ? await this.fastMatches(imdbId, options.title, type, signal)
        : [];
      path = type === 'movie' && quick.length > 0 ? 'fast' : 'inventory';
      const matches = await this.selectMatches({ imdbId, type, options, signal, trace }, quick);
      readingTitle = true;
      const result: AvailabilityResult =
        matches.length === 0
          ? { status: 'absent' }
          : {
              status: 'present',
              entries: await Promise.all(matches.map((item) => this.entry(item, type, signal))),
            };
      this.unavailable = undefined;
      this.results.set(key, result, this.policy.resultTtlMs);
      return this.report(result, path, startedAt, trace);
    } catch (error) {
      const result: AvailabilityResult & { status: 'unknown' } = {
        status: 'unknown',
        reason: failureReason(error),
      };
      if (readingTitle && error instanceof PlexClientError && !error.endpointFailure) {
        // Il server risponde, è questa scheda a non leggersi: gli altri titoli restano verificabili.
        this.results.set(key, result, this.policy.cooldownMs);
        // Potrebbe essere stata tolta o sostituita dopo l'ultima lettura della libreria.
        this.refreshOlderThan(this.policy.staleTitleMs);
      } else {
        this.remember(result);
      }
      return this.report(result, path, startedAt, trace);
    }
  }

  private async selectMatches(
    context: {
      imdbId: string;
      type: ContentType;
      options?: PlexCheckOptions;
      signal: AbortSignal;
      trace: CheckTrace;
    },
    quick: InventoryItem[]
  ): Promise<InventoryItem[]> {
    if (context.type === 'movie' && quick.length > 0) {
      return quick;
    }
    const inventory = await this.inventory(
      context.options?.forceRefresh === true,
      context.signal,
      context.trace
    );
    const known = inventory[context.type].get(context.imdbId.toLowerCase()) ?? [];
    const all = [...known, ...quick];
    const copies = new Map(all.map((item) => [`${item.libraryId}:${item.ratingKey}`, item]));
    return [...copies.values()];
  }

  /**
   * Memorizza il fallimento per un intervallo che dipende dalla causa. Un timeout mentre
   * l'inventario si sta ancora aggiornando non attiva il cooldown: i controlli successivi
   * attendono lo stesso aggiornamento.
   */
  private remember(result: AvailabilityResult & { status: 'unknown' }): void {
    if (result.reason === 'timeout' && this.refreshPromise) {
      return;
    }
    const cooldownMs =
      result.reason === 'timeout' ? this.policy.timeoutCooldownMs : this.policy.cooldownMs;
    this.unavailable = { until: this.now() + cooldownMs, reason: result };
  }

  private async fastMatches(
    imdbId: string,
    title: string,
    type: ContentType,
    signal: AbortSignal
  ): Promise<InventoryItem[]> {
    await this.client.verifyServer(signal);
    const sections = await this.client.validateSections(signal);
    const ids = type === 'movie' ? this.config.movieLibraryIds : this.config.showLibraryIds;
    const matches: InventoryItem[] = [];
    const jobs = ids.map((libraryId) => async () => {
      let items: PlexMetadata[];
      try {
        items = await this.client.searchSection(libraryId, title, signal);
      } catch (error) {
        // Una ricerca per titolo fallita equivale a nessun match: decide l'inventario.
        if (signal.aborted) {
          throw error;
        }
        return;
      }
      for (const metadata of items) {
        if (imdbIdFromMetadata(metadata) === imdbId.toLowerCase()) {
          const item = inventoryItem(metadata, libraryId, sections);
          if (item) {
            matches.push(item);
          }
        }
      }
    });
    await runWithConcurrency(jobs, 3);
    return matches;
  }

  private async inventory(
    forceRefresh: boolean,
    signal: AbortSignal,
    trace: CheckTrace
  ): Promise<Inventory> {
    if (!forceRefresh) {
      this.cached ??=
        this.storage && loadInventory(this.storage, this.now(), inventorySource(this.config));
      if (this.cached && this.cached.expiresAt > this.now()) {
        this.refreshOlderThan(this.policy.freshMs);
        return this.cached.value;
      }
    }
    trace.awaitedRefresh = true;
    return untilAborted(this.refreshPromise ?? this.startRefresh(), signal);
  }

  /** In background: chi sta cercando riceve subito la risposta dall'inventario che c'è. */
  private refreshOlderThan(ageMs: number): void {
    const readAt = (this.cached?.expiresAt ?? 0) - this.ttlMs;
    if (this.now() - readAt > ageMs && !this.refreshPromise) {
      void this.startRefresh();
    }
  }

  /**
   * Avvia l'aggiornamento con un budget proprio: la scadenza del controllo che lo attende non lo
   * interrompe e, se termina mentre il processo è attivo, popola comunque la cache.
   */
  private startRefresh(): Promise<Inventory> {
    const startedAt = this.now();
    const promise = this.readLibrary(AbortSignal.timeout(this.policy.refreshBudgetMs));
    this.refreshPromise = promise;
    // Il gestore è sempre collegato: un fallimento senza controlli in attesa resta gestito.
    promise.then(
      (inventory) => {
        this.refreshPromise = undefined;
        this.unavailable = undefined;
        this.logRefresh({
          status: 'ok',
          durationMs: Math.max(0, this.now() - startedAt),
          movies: inventory.movie.size,
          series: inventory.series.size,
        });
      },
      (error: unknown) => {
        this.refreshPromise = undefined;
        const reason = failureReason(error);
        if (reason !== 'timeout') {
          this.remember({ status: 'unknown', reason });
        }
        this.logRefresh({
          status: 'failed',
          durationMs: Math.max(0, this.now() - startedAt),
          reason,
        });
      }
    );
    return promise;
  }

  private async readLibrary(signal: AbortSignal): Promise<Inventory> {
    await this.client.verifyServer(signal);
    const sections = await this.client.validateSections(signal);
    const inventory: Inventory = { movie: new Map(), series: new Map() };
    const groups: [ContentType, string[]][] = [
      ['movie', this.config.movieLibraryIds],
      ['series', this.config.showLibraryIds],
    ];
    const jobs = groups.flatMap(([type, ids]) =>
      ids.map((id) => () => this.loadSection({ inventory, sections, type, signal }, id))
    );
    await runWithConcurrency(jobs, 3);
    this.cached = { value: inventory, expiresAt: this.now() + this.ttlMs };
    if (this.storage) {
      saveInventory(this.storage, this.cached, inventorySource(this.config));
    }
    return inventory;
  }

  private async loadSection(
    context: {
      inventory: Inventory;
      sections: Map<string, PlexSection>;
      type: ContentType;
      signal: AbortSignal;
    },
    libraryId: string
  ): Promise<void> {
    const { inventory, sections, type, signal } = context;
    const items = await this.client.sectionItems(libraryId, signal);
    for (const metadata of items) {
      const imdbId = imdbIdFromMetadata(metadata);
      const entry = inventoryItem(metadata, libraryId, sections);
      if (!imdbId || !entry) {
        continue;
      }
      inventory[type].set(imdbId, [...(inventory[type].get(imdbId) ?? []), entry]);
    }
  }

  private async entry(
    item: InventoryItem,
    type: ContentType,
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
    startedAt: number,
    trace: CheckTrace
  ): AvailabilityResult {
    this.log({
      path,
      status: result.status,
      durationMs: Math.max(0, this.now() - startedAt),
      awaitedRefresh: trace.awaitedRefresh,
      ...(result.status === 'unknown' ? { reason: result.reason } : {}),
    });
    return result;
  }
}
