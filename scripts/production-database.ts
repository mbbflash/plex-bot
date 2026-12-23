import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { aws, assert } from './aws-cli';
import type { LambdaConfiguration } from './production-contracts';
import { prepareSheets } from './production-sheets';
import { copyToDatabase, setLambdaDatabase } from './production-storage';
import { prepareTvSheets } from './production-tv-sheets';
import { withDrainedWriter } from './production-writer';
import { dynamoDocument, type DynamoDocument } from '../src/infrastructure/dynamo-document';
import { prepareNotificationArchive } from '../src/infrastructure/notification-archive';
import { SheetMirror } from '../src/infrastructure/sheet-mirror';
import { prepareRecoveryControl } from '../src/infrastructure/sheet-recovery-control';
import { prepareRecoveryPanel } from '../src/infrastructure/sheet-recovery-panel';
import { prepareUserAccess } from '../src/infrastructure/sheet-user-access';
import type { TableDocument } from '../src/infrastructure/table-document';

export const functionName = 'plex-bot-prod-bot';

export const withWriterDrained = (timeout: number, work: () => Promise<void>) =>
  withDrainedWriter(
    timeout,
    (value) => {
      aws(
        'lambda',
        'put-function-concurrency',
        '--function-name',
        functionName,
        '--reserved-concurrent-executions',
        String(value)
      );
    },
    work
  );

/** I fogli servono anche come copia; accessi e stato vanno preparati nel database in uso. */
const prepareStorage = async (doc: GoogleSpreadsheet, active: TableDocument) => {
  await prepareSheets(doc);
  await prepareNotificationArchive(doc);
  await prepareTvSheets(doc);
  for (const storage of new Set([doc, active])) {
    await prepareUserAccess(storage);
    await prepareRecoveryControl(storage);
    await prepareRecoveryPanel(storage);
  }
};

export const prepare = async (doc: GoogleSpreadsheet, active: TableDocument, timeout: number) => {
  // Un rilascio non deve mai cambiare database in silenzio: lo fanno solo le due operazioni.
  assert(
    Boolean(process.env.DYNAMODB_TABLE?.trim()) === (doc !== active),
    'DYNAMODB_TABLE differs from the deployed value; run migrate-dynamodb or return-to-sheets'
  );
  await withWriterDrained(timeout, () => prepareStorage(doc, active));
};

/** Copia e cambio avvengono a bot fermo: nessuna richiesta può finire solo nel vecchio archivio. */
const migrateToDynamo = async (
  doc: GoogleSpreadsheet,
  database: DynamoDocument | undefined,
  config: LambdaConfiguration
) => {
  const tableName = process.env.DYNAMODB_TABLE?.trim();
  assert(!database, 'DynamoDB is already the active database');
  assert(tableName, 'Set the DYNAMODB_TABLE production variable first');
  await withWriterDrained(config.Timeout, async () => {
    await prepareStorage(doc, doc);
    await copyToDatabase(doc, dynamoDocument(tableName)!);
    setLambdaDatabase(functionName, config.Environment.Variables, tableName);
  });
};

const returnToSheets = async (
  doc: GoogleSpreadsheet,
  database: DynamoDocument | undefined,
  config: LambdaConfiguration
) => {
  assert(database, 'Google Sheets is already the active database');
  assert(!process.env.DYNAMODB_TABLE?.trim(), 'Clear the DYNAMODB_TABLE production variable first');
  await withWriterDrained(config.Timeout, async () => {
    const mirror = new SheetMirror(database, () => doc);
    assert(await mirror.copyAll(), 'Sheets copy is incomplete; wait a minute and retry');
    setLambdaDatabase(functionName, config.Environment.Variables, '');
  });
};

/** Restituisce false se l'operazione richiesta non riguarda il cambio di database. */
export const changeDatabase = async (
  operation: string,
  doc: GoogleSpreadsheet,
  database: DynamoDocument | undefined,
  config: LambdaConfiguration
): Promise<boolean> => {
  if (operation === 'migrate-dynamodb') {
    await migrateToDynamo(doc, database, config);
    return true;
  }
  if (operation === 'return-to-sheets') {
    await returnToSheets(doc, database, config);
    return true;
  }
  return false;
};
