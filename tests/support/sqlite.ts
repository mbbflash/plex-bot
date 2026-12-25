import type { SqlDatabase } from '../../src/infrastructure/sql-document';

type Statement = { all(...values: (string | number)[]): Record<string, unknown>[] };

/** SQLite vero di Node, con la stessa interfaccia sincrona di Cloudflare. */
export const sqlite = (): SqlDatabase => {
  // Jest non conosce ancora il modulo, che esiste solo con il prefisso `node:`.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const database = new DatabaseSync(':memory:');
  return {
    exec: (query, ...values) => {
      const rows = (database.prepare(query) as unknown as Statement).all(...values);
      return { toArray: () => rows };
    },
  };
};
