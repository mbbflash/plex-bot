import type { MonthNews, RadarKind, RadarSeries } from '../domain/radar';
import type { SqlDatabase } from './bot-database';

const DAY_MS = 86_400_000;
/** TMDB permette di conservare i suoi dati per sei mesi; un'assenza si ricontrolla prima. */
const FOUND_MS = 150 * DAY_MS;
const MISSING_MS = 30 * DAY_MS;
const HIDDEN_LIMIT = 500;

/** Un messaggio in preparazione: ogni esecuzione ne fa un pezzo e lo lascia scritto qui. */
export interface RadarRun {
  kind: RadarKind;
  /** L'appuntamento, assente quando il messaggio è stato chiesto con un comando. */
  appointment?: string;
  asked: boolean;
  from: string;
  to: string;
  failures: number;
  /** Falso finché non è pronto l'elenco delle schede da leggere. */
  listed: boolean;
  /** Schede ancora da leggere, in ordine di importanza. */
  series: number[];
  films: number[];
  /** Serie su Plex e serie chieste, con il numero di TMDB. */
  owned: number[];
  wanted: number[];
  week: RadarSeries[];
  month: MonthNews;
}

/** L'ultimo elenco mensile, per i pulsanti che nascondono un titolo. */
export interface RadarList {
  id: string;
  items: { key: string; title: string }[];
}

type SavedIds = Record<string, [tmdb: number, readAt: number]>;

/** Poche righe intere: una per titolo consumerebbe la quota gratuita di scritture. */
export class SqlRadar {
  constructor(private readonly sql: SqlDatabase) {
    sql.exec('CREATE TABLE IF NOT EXISTS bot_radar (name TEXT PRIMARY KEY, value TEXT)');
  }

  get run(): RadarRun | undefined {
    return this.get<RadarRun>('run');
  }

  set run(run: RadarRun | undefined) {
    this.set('run', run ?? null);
  }

  get list(): RadarList | undefined {
    return this.get<RadarList>('list');
  }

  set list(list: RadarList) {
    this.set('list', list);
  }

  done(kind: RadarKind): string | undefined {
    return this.get<string>(`done-${kind}`);
  }

  markDone(kind: RadarKind, appointment: string): void {
    this.set(`done-${kind}`, appointment);
  }

  asked(kind: RadarKind): boolean {
    return this.get<boolean>(`asked-${kind}`) ?? false;
  }

  ask(kind: RadarKind, asked: boolean): void {
    this.set(`asked-${kind}`, asked);
  }

  /** TMDB è spento e chi gestisce il bot lo sa già. */
  get offTold(): boolean {
    return this.get<boolean>('off') ?? false;
  }

  set offTold(told: boolean) {
    if (told !== this.offTold) {
      this.set('off', told);
    }
  }

  /** I numeri di TMDB ancora validi; 0 per i titoli che TMDB non conosce. */
  ids(now: number): Map<string, number> {
    return new Map(
      Object.entries(this.get<SavedIds>('ids') ?? {})
        .filter(([, [tmdb, readAt]]) => now - readAt < (tmdb ? FOUND_MS : MISSING_MS))
        .map(([imdb, [tmdb]]) => [imdb, tmdb])
    );
  }

  saveIds(found: Map<string, number>, now: number): void {
    const kept = Object.entries(this.get<SavedIds>('ids') ?? {}).filter(
      ([, [, readAt]]) => now - readAt < FOUND_MS
    );
    const added = [...found].map(([imdb, tmdb]) => [imdb, [tmdb, now]]);
    this.set('ids', Object.fromEntries([...kept, ...added]));
  }

  hidden(): Set<string> {
    return new Set(this.get<string[]>('hidden') ?? []);
  }

  hide(key: string, hidden: boolean): void {
    const others = [...this.hidden()].filter((item) => item !== key);
    this.set('hidden', (hidden ? [...others, key] : others).slice(-HIDDEN_LIMIT));
  }

  private get<Value>(name: string): Value | undefined {
    const [row] = this.sql.exec('SELECT value FROM bot_radar WHERE name = ?', name).toArray();
    return row ? ((JSON.parse(String(row.value)) as Value | null) ?? undefined) : undefined;
  }

  private set(name: string, value: unknown): void {
    this.sql.exec(
      'INSERT OR REPLACE INTO bot_radar (name, value) VALUES (?, ?)',
      name,
      JSON.stringify(value)
    );
  }
}
