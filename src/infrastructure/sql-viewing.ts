import { noTitles, type SeenTitles } from '../domain/viewing';
import type { ViewingSummary } from '../domain/viewing-stats';
import type { SqlDatabase } from './bot-database';

export interface PlexLoad {
  /** Il massimo di persone insieme. */
  peak: number;
  /** Quota del tempo di visione in cui il PC ha convertito il video, da 0 a 1. */
  converting: number;
  /** Il primo giorno contato, come 2026-01-31. */
  from: string;
}

type SavedSeen = { films: string[]; shows: [string, number, string[]][] };

/**
 * Solo riepiloghi, rifatti ogni notte: chi ha guardato che cosa resta in Plex. Queste tabelle non
 * finiscono nel backup; se si perdono, si rileggono da Plex. Nel report vanno solo totali e titoli.
 */
export class SqlViewing {
  constructor(private readonly sql: SqlDatabase) {
    sql.exec('CREATE TABLE IF NOT EXISTS bot_viewing (name TEXT PRIMARY KEY, value TEXT)');
    sql.exec(
      'CREATE TABLE IF NOT EXISTS bot_plex_load (day TEXT PRIMARY KEY, watching INTEGER, converting INTEGER, peak INTEGER)'
    );
  }

  get summary(): ViewingSummary | undefined {
    return this.get('summary');
  }

  set summary(summary: ViewingSummary | undefined) {
    this.set('summary', summary);
  }

  /** Qualcuno ha chiesto le statistiche prima che ci fossero. */
  get asked(): boolean {
    return this.get<boolean>('asked') ?? false;
  }

  set asked(value: boolean) {
    this.set('asked', value);
  }

  /** I titoli visti almeno una volta e fin dove è stata letta la cronologia. */
  seen(): { titles: SeenTitles; until: number } {
    const saved = this.get<SavedSeen & { until: number }>('seen');
    return saved
      ? {
          until: saved.until,
          titles: {
            films: new Set(saved.films),
            shows: new Map(
              saved.shows.map(([id, last, episodes]) => [id, { last, episodes: new Set(episodes) }])
            ),
          },
        }
      : { until: 0, titles: noTitles() };
  }

  saveSeen({ films, shows }: SeenTitles, until: number): void {
    this.set('seen', {
      until,
      films: [...films],
      shows: [...shows].map(([id, { last, episodes }]) => [id, last, [...episodes]]),
    });
  }

  addLoad(day: string, watching: number, converting: number): void {
    this.sql.exec(
      'INSERT INTO bot_plex_load (day, watching, converting, peak) VALUES (?, ?, ?, ?) ON CONFLICT (day) DO UPDATE SET watching = watching + excluded.watching, converting = converting + excluded.converting, peak = max(peak, excluded.peak)',
      day,
      watching,
      converting,
      watching
    );
  }

  removeLoadBefore(day: string): void {
    this.sql.exec('DELETE FROM bot_plex_load WHERE day < ?', day);
  }

  load(since: string): PlexLoad | undefined {
    const [row] = this.sql
      .exec(
        'SELECT sum(watching) AS watching, sum(converting) AS converting, max(peak) AS peak, (SELECT min(day) FROM bot_plex_load) AS first FROM bot_plex_load WHERE day >= ?',
        since
      )
      .toArray();
    const watching = Number(row?.watching ?? 0);
    return watching
      ? {
          peak: Number(row.peak),
          converting: Number(row.converting) / watching,
          from: String(row.first),
        }
      : undefined;
  }

  private get<Value>(name: string): Value | undefined {
    const [row] = this.sql.exec('SELECT value FROM bot_viewing WHERE name = ?', name).toArray();
    return row ? ((JSON.parse(String(row.value)) as Value | null) ?? undefined) : undefined;
  }

  private set(name: string, value: unknown): void {
    this.sql.exec(
      'INSERT OR REPLACE INTO bot_viewing (name, value) VALUES (?, ?)',
      name,
      JSON.stringify(value ?? null)
    );
  }
}
