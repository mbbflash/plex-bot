import type { SqlDatabase } from './bot-database';

/**
 * Le richieste di film già proposte come arrivate e il messaggio che le elenca, nello stesso ordine:
 * ognuna si propone una volta sola. Non finisce nella copia su Sheets né nel backup.
 */
export class SqlArrivals {
  constructor(private readonly sql: SqlDatabase) {
    sql.exec(
      'CREATE TABLE IF NOT EXISTS arrivals (request TEXT PRIMARY KEY, message INTEGER, position INTEGER)'
    );
  }

  proposed(): Set<string> {
    return new Set(
      this.sql
        .exec('SELECT request FROM arrivals')
        .toArray()
        .map((row) => String(row.request))
    );
  }

  add(message: number, requests: string[]): void {
    requests.forEach((request, position) =>
      this.sql.exec(
        'INSERT OR REPLACE INTO arrivals (request, message, position) VALUES (?, ?, ?)',
        request,
        message,
        position
      )
    );
  }

  listed(message: number): string[] {
    return this.sql
      .exec('SELECT request FROM arrivals WHERE message = ? ORDER BY position', message)
      .toArray()
      .map((row) => String(row.request));
  }
}
