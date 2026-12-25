import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import { startPolling } from './bot/create-bot';
import { configuredBot, prepareTables } from './configured-bot';
import { lambdaOkResponse, lambdaUnauthorizedResponse, runtimeEnvironment } from './config/runtime';
import { createDocument } from './infrastructure/google-document';
import { dynamoDocument } from './infrastructure/dynamo-document';
import { SheetMirror } from './infrastructure/sheet-mirror';
import { prepareUserAccess } from './infrastructure/sheet-user-access';
import { AwsRecoveryScheduler } from './infrastructure/aws-recovery-scheduler';
import type { FastRecoveryTick } from './domain/recovery-control';
import { authenticWebhook } from './domain/webhook-secret';

// Con DYNAMODB_TABLE il database è DynamoDB e Google Sheets ne riceve solo una copia.
const database = dynamoDocument();
const mirror =
  database && process.env.GOOGLE_SPREADSHEET_ID?.trim()
    ? new SheetMirror(database, createDocument)
    : undefined;

// Il bot viene creato una volta per container Lambda e riutilizzato nelle invocazioni successive.
const bot = configuredBot(
  runtimeEnvironment,
  database ? () => database : createDocument,
  process.env.RECOVERY_CLOCK_RULE && process.env.RECOVERY_CLOCK_FUNCTION
    ? new AwsRecoveryScheduler(process.env.RECOVERY_CLOCK_RULE, process.env.RECOVERY_CLOCK_FUNCTION)
    : undefined
);

if (runtimeEnvironment.polling) {
  // Non blocchiamo il caricamento del modulo mentre grammY avvia il polling locale.
  void prepareUserAccess(database ?? createDocument()).then(() =>
    startPolling(bot, runtimeEnvironment.logChannel)
  );
}

/** Primo avvio su una tabella vuota: crea gli stati iniziali e i fogli della copia. */
const prepareStorage = async (): Promise<void> => {
  if (!database) {
    throw new Error('Storage preparation requires DynamoDB');
  }
  await mirror?.prepare();
  await prepareTables(database);
  if (mirror && !(await mirror.copyAll())) {
    throw new Error('Google Sheets copy failed');
  }
};

/** Adatta il body di API Gateway o della Function URL al formato Update atteso da grammY. */
export const handler = async (
  event:
    APIGatewayProxyEvent | { task: 'recover-request-logs' | 'prepare-storage' } | FastRecoveryTick
): Promise<APIGatewayProxyResult> => {
  if ('task' in event && event.task === 'fast-recover-request-logs') {
    await bot.fastRecovery(event);
    return lambdaOkResponse;
  }
  if ('task' in event && event.task === 'prepare-storage') {
    await prepareStorage();
    return lambdaOkResponse;
  }
  if ('task' in event && event.task === 'recover-request-logs') {
    try {
      await bot.recoverLogs();
    } finally {
      await mirror?.copyAll();
    }
    return lambdaOkResponse;
  }
  if (!('body' in event)) {
    throw new Error('Unknown bot event');
  }
  // Ogni controllo successivo si fida dell'identità scritta nell'update: va autenticato prima.
  if (!authenticWebhook(event.headers, runtimeEnvironment.webhookSecret)) {
    return lambdaUnauthorizedResponse;
  }
  const update = JSON.parse(event.body ?? '{}') as Update;
  try {
    await bot.handleUpdate(update);
  } finally {
    await mirror?.copyChanges();
  }
  return lambdaOkResponse;
};
