import { BotDatabase } from '../../src/infrastructure/bot-database';
import { localDatabase } from '../../src/infrastructure/local-database';
import { tableSchemas, type TableName } from '../../src/infrastructure/stored-tables';

/** Database vero in memoria, letto anche dall'esterno come farebbe un bot riavviato. */
export const memoryDatabase = () => {
  const sql = localDatabase();
  const faults = { save: false };
  const database = new BotDatabase({
    exec: (query, ...values) => {
      if (faults.save && query.startsWith('UPDATE')) {
        faults.save = false;
        throw new Error('save failed');
      }
      return sql.exec(query, ...values);
    },
  });
  let next = 0;
  return {
    sql,
    database,
    faults,
    /** Le righe storiche di una prova possono non avere un'identità propria. */
    seed: async (name: TableName, ...rows: object[]) => {
      const { key } = tableSchemas[name];
      await database.table(name).addRows(rows.map((row) => ({ [key]: `row-${++next}`, ...row })));
    },
    /** Le celle salvate; quelle mai scritte non compaiono. */
    rows: (name: TableName): Record<string, string>[] =>
      sql
        .exec('SELECT data FROM bot_rows WHERE name = ? ORDER BY position', name)
        .toArray()
        .map(({ data }) => JSON.parse(String(data)) as Record<string, string>),
  };
};
