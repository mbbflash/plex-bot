import type { SqlDatabase } from '../infrastructure/bot-database';

const ROW = 'failed-updates';
const ATTEMPTS = 3;
const PATIENCE_MS = 60_000;
const REMEMBERED = 20;

type Failure = [update: number, attempts: number, firstAt: number];

/**
 * Telegram riconsegna un aggiornamento finché il bot risponde con un errore, e intanto può
 * trattenere quelli degli altri. Un guasto breve ha il tempo di passare; oltre, si rinuncia.
 */
export class FailedUpdates {
  constructor(
    private readonly sql: SqlDatabase,
    private readonly now = Date.now
  ) {
    sql.exec('CREATE TABLE IF NOT EXISTS bot_cache (name TEXT PRIMARY KEY, value TEXT)');
  }

  /** Registra il tentativo fallito; `true` quando conviene non farselo più riconsegnare. */
  shouldGiveUp(update: number): boolean {
    const saved = this.load();
    const [, attempts, firstAt] = saved.find(([id]) => id === update) ?? [update, 0, this.now()];
    const others = saved.filter(([id]) => id !== update);
    const giveUp = attempts + 1 >= ATTEMPTS && this.now() - firstAt >= PATIENCE_MS;
    this.save(giveUp ? others : [...others, [update, attempts + 1, firstAt]]);
    return giveUp;
  }

  private load(): Failure[] {
    try {
      const [row] = this.sql.exec('SELECT value FROM bot_cache WHERE name = ?', ROW).toArray();
      return row ? (JSON.parse(String(row.value)) as Failure[]) : [];
    } catch {
      return [];
    }
  }

  private save(failures: Failure[]): void {
    this.sql.exec(
      'INSERT OR REPLACE INTO bot_cache (name, value) VALUES (?, ?)',
      ROW,
      JSON.stringify(failures.slice(-REMEMBERED))
    );
  }
}
