import type { InventoryStorage } from '../infrastructure/plex-inventory';
import type { SqlDatabase } from '../infrastructure/sql-document';

/** Una sola riga: migliaia di titoli separati consumerebbero la quota giornaliera di scritture. */
export const savedInventory = (sql: SqlDatabase): InventoryStorage => {
  sql.exec('CREATE TABLE IF NOT EXISTS bot_cache (name TEXT PRIMARY KEY, value TEXT)');
  return {
    load: () => {
      const [row] = sql.exec("SELECT value FROM bot_cache WHERE name = 'plex'").toArray();
      return row && String(row.value);
    },
    save: (value) => {
      sql.exec("INSERT OR REPLACE INTO bot_cache (name, value) VALUES ('plex', ?)", value);
    },
  };
};
