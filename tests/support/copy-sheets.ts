import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { tableNames, tableSchemas } from '../../src/infrastructure/dynamo-document';
import type { TableDocument, TableName } from '../../src/infrastructure/table-document';

type Cells = Record<string, string>;

/** Documento Google con tutti i fogli del bot, abbastanza fedele per copia e migrazione. */
export const copySheets = (initial: Partial<Record<TableName, Cells[]>> = {}) => {
  const data = Object.fromEntries(
    tableNames.map((name) => [name, structuredClone(initial[name] ?? [])])
  ) as Record<TableName, Cells[]>;
  const writes = jest.fn();
  const sheets = Object.fromEntries(
    tableNames.map((name) => [
      name,
      {
        headerValues: tableSchemas[name].headers,
        loadHeaderRow: async () => {},
        getRows: async () =>
          data[name].map((saved) => {
            const row = { ...saved };
            return {
              get: (key: string) => row[key],
              toObject: () => ({ ...row }),
              assign: (values: Cells) => Object.assign(row, values),
              save: async (options?: unknown) => {
                writes('save', name, options);
                Object.assign(saved, row);
              },
              delete: async () => {
                writes('delete', name);
                data[name].splice(data[name].indexOf(saved), 1);
              },
            };
          }),
        addRows: async (rows: Cells[], options?: unknown) => {
          writes('add', name, options);
          data[name].push(...structuredClone(rows));
        },
      },
    ])
  );
  const loadInfo = jest.fn(async () => {});
  const doc = { loadInfo, sheetsById: { 0: sheets.requests }, sheetsByTitle: sheets };
  return {
    data,
    writes,
    loadInfo,
    google: doc as unknown as GoogleSpreadsheet,
    source: doc as unknown as TableDocument,
  };
};
