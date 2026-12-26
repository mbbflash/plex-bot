import type { PlexEnvironment } from '../config/environment';
import type { LibraryFilm, LibraryShow, Viewing, ViewingLibrary } from '../domain/viewing';
import type { PlexClient, PlexMetadata } from './plex-client';
import { PlexClientError } from './plex-client-error';
import { imdbIdFromMetadata, toDate } from './plex-metadata';

/** Righe piccole: pagine grandi fanno stare la lettura nelle 50 chiamate per esecuzione. */
const HISTORY_PAGE = 1_000;
/** Il PC può metterci un po' a preparare una pagina; nessuno la sta aspettando. */
const PAGE_MS = 20_000;
/** Oltre, chi ha aperto le statistiche aspetterebbe troppo: si mostrano senza questa riga. */
const NOW_MS = 4_000;

type Client = Pick<
  PlexClient,
  'read' | 'verifyServer' | 'validateSections' | 'sectionItems' | 'sectionFilms'
>;
type Libraries = Pick<PlexEnvironment, 'movieLibraryIds' | 'showLibraryIds'>;

export interface ViewingPage {
  viewings: Viewing[];
  /** Quante righe ha dato Plex, comprese quelle che non interessano. */
  rows: number;
  more: boolean;
  /** La più recente della pagina. */
  last: number;
}

const milliseconds = (seconds: unknown) =>
  typeof seconds === 'number' && Number.isFinite(seconds) ? seconds * 1_000 : undefined;
const minutes = (value: unknown) =>
  typeof value === 'number' && value > 0 && Number.isFinite(value) ? value / 60_000 : undefined;
/** I nomi li scelgono le persone: niente caratteri invisibili che scambiano l'ordine del testo. */
const cleaned = (text: unknown) =>
  typeof text === 'string'
    ? text
        .replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ')
        .trim()
        .slice(0, 80)
    : '';

/** Musica, foto e librerie che il bot non gestisce restano fuori. */
const toViewing = (row: PlexMetadata, libraries: Set<string>): Viewing | undefined => {
  const at = milliseconds(row.viewedAt);
  const known = row.librarySectionID === undefined || libraries.has(String(row.librarySectionID));
  const title = cleaned(row.title);
  const show = cleaned(row.grandparentTitle);
  if (!at || typeof row.accountID !== 'number' || !known) {
    return undefined;
  }
  const viewing = {
    account: row.accountID,
    at,
    key: row.ratingKey,
    title,
    released: row.originallyAvailableAt,
  };
  // Plex può lasciare un film senza titolo: conta lo stesso, il nome si cerca nella libreria.
  if (row.type === 'movie' && (title || row.ratingKey)) {
    return viewing;
  }
  const code = `${row.parentIndex ?? '?'}-${row.index ?? title}`;
  return row.type === 'episode' && show ? { ...viewing, episode: { show, code } } : undefined;
};

const common = (item: PlexMetadata) => ({
  key: item.ratingKey ?? '',
  title: cleaned(item.title),
  addedAt: toDate(item.addedAt)?.valueOf() ?? Date.now(),
  minutes: minutes(item.duration),
  imdb: imdbIdFromMetadata(item),
});

export class PlexViewing {
  private readonly libraries: Set<string>;

  constructor(
    private readonly client: Client,
    private readonly config: Libraries
  ) {
    this.libraries = new Set([...config.movieLibraryIds, ...config.showLibraryIds]);
  }

  /** Una pagina di visioni finite dopo `since`, dalla più vecchia o dalla più recente. */
  async page(
    since: number,
    order: 'asc' | 'desc',
    start: number,
    signal: AbortSignal
  ): Promise<ViewingPage> {
    const { Metadata: rows = [], totalSize } = await this.client.read(
      '/status/sessions/history/all',
      {
        sort: `viewedAt:${order}`,
        'viewedAt>': String(Math.floor(since / 1_000)),
        'X-Plex-Container-Start': String(start),
        'X-Plex-Container-Size': String(HISTORY_PAGE),
      },
      { signal, timeoutMs: PAGE_MS }
    );
    const times = rows.flatMap(({ viewedAt }) => milliseconds(viewedAt) ?? []);
    // Se Plex ignorasse il filtro, la lettura ripartirebbe ogni volta dall'inizio senza finire mai.
    if (times.some((time) => time < Math.floor(since / 1_000) * 1_000)) {
      throw new PlexClientError('invalid-response');
    }
    return {
      viewings: rows.flatMap((row) => toViewing(row, this.libraries) ?? []),
      rows: rows.length,
      more:
        rows.length > 0 &&
        (totalSize === undefined ? rows.length >= HISTORY_PAGE : start + rows.length < totalSize),
      last: Math.max(since, ...times),
    };
  }

  /** I nomi delle persone, per numero di account. */
  async accounts(signal: AbortSignal): Promise<Map<number, string>> {
    const { Account = [] } = await this.client.read('/accounts', {}, { signal });
    return new Map(
      Account.flatMap(({ id, name }) => (id && cleaned(name) ? [[id, cleaned(name)]] : []))
    );
  }

  async library(signal: AbortSignal): Promise<ViewingLibrary> {
    await this.client.verifyServer(signal);
    await this.client.validateSections(signal);
    const films: LibraryFilm[] = [];
    const shows: LibraryShow[] = [];
    for (const id of this.config.movieLibraryIds) {
      for (const item of await this.client.sectionFilms(id, signal)) {
        const parts = (item.Media ?? []).flatMap(({ Part = [] }) => Part);
        films.push({
          ...common(item),
          released: item.originallyAvailableAt,
          bytes: parts.reduce((sum, { size = 0 }) => sum + size, 0),
        });
      }
    }
    for (const id of this.config.showLibraryIds) {
      for (const item of await this.client.sectionItems(id, signal)) {
        shows.push({ ...common(item), episodes: item.leafCount ?? 0 });
      }
    }
    return { films, shows };
  }

  /** Quanti stanno guardando adesso e per quanti il PC deve convertire il video. */
  async now(): Promise<{ watching: number; converting: number }> {
    const { Metadata: rows = [] } = await this.client.read(
      '/status/sessions',
      {},
      { signal: AbortSignal.timeout(NOW_MS) }
    );
    const videos = rows.filter(({ type }) => type === 'movie' || type === 'episode');
    return {
      watching: videos.length,
      converting: videos.filter(
        ({ TranscodeSession: session }) => session?.videoDecision === 'transcode'
      ).length,
    };
  }
}
