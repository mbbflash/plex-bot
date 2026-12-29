import type { InventoryStorage } from '../infrastructure/plex-inventory';
import type { SqlDatabase } from '../infrastructure/bot-database';

/** Una sola riga per nome: migliaia di titoli separati consumerebbero la quota di scritture. */
export const savedInventory = (sql: SqlDatabase, name = 'plex'): InventoryStorage => {
  sql.exec('CREATE TABLE IF NOT EXISTS bot_cache (name TEXT PRIMARY KEY, value TEXT)');
  return {
    load: () => {
      const [row] = sql.exec('SELECT value FROM bot_cache WHERE name = ?', name).toArray();
      return row && String(row.value);
    },
    save: (value) => {
      sql.exec('INSERT OR REPLACE INTO bot_cache (name, value) VALUES (?, ?)', name, value);
    },
  };
};
