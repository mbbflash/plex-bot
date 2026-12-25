import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aws, assert } from './aws-cli';
import type { DynamoDocument } from '../src/infrastructure/dynamo-document';
import { tableNames } from '../src/infrastructure/stored-tables';
import type { TableDocument } from '../src/infrastructure/table-document';

const cells = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value ?? '')]));

/**
 * Copia ogni foglio nella tabella, che non è ancora in uso, e la rilegge per confrontarla.
 * Si può ripetere dopo un errore: parte sempre da zero e non modifica Google Sheets.
 */
export const copyToDatabase = async (sheets: TableDocument, database: DynamoDocument) => {
  await sheets.loadInfo();
  const copied: Record<string, number> = {};
  for (const name of tableNames) {
    const sheet = name === 'requests' ? sheets.sheetsById[0] : sheets.sheetsByTitle[name];
    assert(sheet, `Missing ${name} worksheet`);
    const rows = (await sheet.getRows()).map((row) => cells(row.toObject()));
    await database.clear(name);
    for (const [index, row] of rows.entries()) {
      await database.insert(name, row, index + 1);
    }
    const saved = await database.read(name);
    assert(
      saved.length === rows.length &&
        saved.every(({ data }, index) =>
          Object.entries(rows[index]).every(([key, value]) => data[key] === value)
        ),
      `Copied ${name} rows do not match the worksheet`
    );
    copied[name] = rows.length;
  }
  console.log(JSON.stringify({ databaseCopied: true, rows: copied }));
};

/** Le variabili contengono segreti: passano da un file privato, mai dalla riga di comando. */
export const setLambdaDatabase = (
  functionName: string,
  variables: Record<string, string>,
  tableName: string
) => {
  const directory = mkdtempSync(join(tmpdir(), 'plex-env-'));
  const file = join(directory, 'environment.json');
  try {
    writeFileSync(
      file,
      JSON.stringify({ Variables: { ...variables, DYNAMODB_TABLE: tableName } }),
      { mode: 0o600 }
    );
    aws(
      'lambda',
      'update-function-configuration',
      '--function-name',
      functionName,
      '--environment',
      `file://${file}`
    );
  } finally {
    rmSync(directory, { recursive: true });
  }
  aws('lambda', 'wait', 'function-updated-v2', '--function-name', functionName);
  console.log(JSON.stringify({ activeDatabase: tableName ? 'dynamodb' : 'sheets' }));
};
