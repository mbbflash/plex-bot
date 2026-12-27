import type { SqlDatabase } from './bot-database';

/** Un titolo cercato quando su Plex c'era già; `season` solo per una stagione precisa. */
interface PresentTitle {
  user: number;
  imdb: string;
  season?: number;
}

const DAY_MS = 24 * 60 * 60_000;
const KEEP_MS = 30 * DAY_MS;
/** Molto sopra l'uso normale: nessuno deve poter riempire il canale. */
const MAX_DAILY = 20;

/**
 * Una riga per avviso, tolta dopo un mese. Serve solo a non ripetersi, quindi non finisce nella copia
 * su Sheets né nel backup.
 */
export class SqlPresentNotices {
  constructor(
    private readonly sql: SqlDatabase,
    private readonly now = Date.now
  ) {
    sql.exec(
      'CREATE TABLE IF NOT EXISTS present_notices (user INTEGER, title TEXT, at INTEGER, PRIMARY KEY (user, title)) WITHOUT ROWID'
    );
  }

  /** Falso se l'avviso è recente, o se la stessa persona oggi ne ha già generati molti. */
  allows({ user, ...title }: PresentTitle): boolean {
    const now = this.now();
    const recent = this.sql
      .exec('SELECT title, at FROM present_notices WHERE user = ? AND at > ?', user, now - KEEP_MS)
      .toArray();
    return (
      !recent.some((row) => row.title === this.key(title)) &&
      recent.filter(({ at }) => Number(at) > now - DAY_MS).length < MAX_DAILY
    );
  }

  add({ user, ...title }: PresentTitle): void {
    const now = this.now();
    this.sql.exec('DELETE FROM present_notices WHERE at <= ?', now - KEEP_MS);
    this.sql.exec(
      'INSERT OR REPLACE INTO present_notices (user, title, at) VALUES (?, ?, ?)',
      user,
      this.key(title),
      now
    );
  }

  private key({ imdb, season }: Omit<PresentTitle, 'user'>): string {
    return season === undefined ? imdb : `${imdb}:${season}`;
  }
}
