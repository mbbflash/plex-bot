import {
  mergeCells,
  storedRow,
  tableNames,
  tableSchemas,
  type StoredRow,
  type Table,
  type TableName,
} from './stored-tables';
import { SqlArrivals } from './sql-arrivals';
import { SqlOpenCards } from './sql-open-cards';
import { SqlPresentNotices } from './sql-present-notices';

/** Parte di `ctx.storage.sql` usata qui: SQLite nello stesso processo, senza rete. */
export interface SqlDatabase {
  exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] };
}

/**
 * Database del bot su Cloudflare. Il Durable Object è l'unico a scriverci, quindi le righe lette
 * restano in memoria finché vive: le letture successive non interrogano né interpretano nulla.
 */
export class BotDatabase {
  /** Le schermate aperte nelle chat; non sono dati da copiare. */
  readonly openCards: SqlOpenCards;
  readonly arrivals: SqlArrivals;
  readonly presentNotices: SqlPresentNotices;
  private readonly tables: Record<TableName, Table>;
  private readonly loaded = new Map<TableName, StoredRow[]>();
  private readonly changed = new Set<TableName>();
  private revision = 0;
  private lastPosition = 0;

  constructor(private readonly sql: SqlDatabase) {
    sql.exec(
      'CREATE TABLE IF NOT EXISTS bot_rows (name TEXT, id TEXT, position INTEGER, data TEXT, PRIMARY KEY (name, id)) WITHOUT ROWID'
    );
    this.openCards = new SqlOpenCards(sql);
    this.arrivals = new SqlArrivals(sql);
    this.presentNotices = new SqlPresentNotices(sql);
    this.tables = Object.fromEntries(tableNames.map((name) => [name, this.access(name)])) as Record<
      TableName,
      Table
    >;
  }

  table(name: TableName): Table {
    return this.tables[name];
  }

  /** Un update che non ha scritto nulla non deve programmare una copia. */
  hasChanges(): boolean {
    return this.changed.size > 0;
  }

  /** Tabelle scritte dall'ultima chiamata; servono alla copia su Sheets. */
  takeChanged(): TableName[] {
    const names = [...this.changed];
    this.changed.clear();
    return names;
  }

  async read(name: TableName): Promise<StoredRow[]> {
    return [...this.rows(name)];
  }

  private rows(name: TableName): StoredRow[] {
    let rows = this.loaded.get(name);
    if (!rows) {
      rows = this.sql
        .exec('SELECT id, position, data FROM bot_rows WHERE name = ? ORDER BY position', name)
        .toArray()
        .map((row) => ({
          id: String(row.id),
          position: Number(row.position),
          revision: '0',
          data: JSON.parse(String(row.data)) as Record<string, string>,
        }));
      this.loaded.set(name, rows);
    }
    return rows;
  }

  /** Una chiave già presente è un errore, mai una sovrascrittura. */
  private insert(name: TableName, values: object): void {
    const data = mergeCells({}, values);
    const id = data[tableSchemas[name].key];
    if (!id) {
      throw new Error(`Missing ${name} row identity`);
    }
    const rows = this.rows(name);
    this.lastPosition = Math.max(
      this.lastPosition + 1,
      (rows.at(-1)?.position ?? 0) + 1,
      Date.now() * 1000
    );
    const position = this.lastPosition;
    this.sql.exec(
      'INSERT INTO bot_rows (name, id, position, data) VALUES (?, ?, ?, ?)',
      name,
      id,
      position,
      JSON.stringify(data)
    );
    rows.push({ id, position, revision: this.nextRevision(), data });
    this.changed.add(name);
  }

  private update(name: TableName, current: StoredRow, data: Record<string, string>): StoredRow {
    const rows = this.rows(name);
    const index = rows.findIndex((row) => row.id === current.id);
    if (rows[index]?.revision !== current.revision) {
      throw new Error(`The ${name} row changed after it was read`);
    }
    this.sql.exec(
      'UPDATE bot_rows SET data = ? WHERE name = ? AND id = ?',
      JSON.stringify(data),
      name,
      current.id
    );
    const next = { ...current, revision: this.nextRevision(), data };
    rows[index] = next;
    this.changed.add(name);
    return next;
  }

  private remove(name: TableName, current: StoredRow): void {
    const rows = this.rows(name);
    this.sql.exec('DELETE FROM bot_rows WHERE name = ? AND id = ?', name, current.id);
    this.loaded.set(
      name,
      rows.filter((row) => row.id !== current.id)
    );
    this.changed.add(name);
  }

  private nextRevision(): string {
    this.revision += 1;
    return String(this.revision);
  }

  private access(name: TableName): Table {
    return {
      getRows: async () =>
        this.rows(name).map((stored) =>
          storedRow(name, stored, {
            save: async (current, data) => this.update(name, current, data),
            remove: async (current) => this.remove(name, current),
          })
        ),
      addRow: async (values) => this.insert(name, values),
      addRows: async (items) => items.forEach((values) => this.insert(name, values)),
    };
  }
}
