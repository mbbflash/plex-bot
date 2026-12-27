import type { SqlDatabase } from './bot-database';

type Statement = { all(...values: (string | number)[]): Record<string, unknown>[] };

/** SQLite di Node con la stessa interfaccia sincrona di Cloudflare, per lo sviluppo e le prove. */
export const localDatabase = (file = ':memory:'): SqlDatabase => {
  // Jest non conosce ancora il modulo, che esiste solo con il prefisso `node:`.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const database = new DatabaseSync(file);
  return {
    exec: (query, ...values) => {
      const rows = (database.prepare(query) as unknown as Statement).all(...values);
      return { toArray: () => rows };
    },
  };
};
