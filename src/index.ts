import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import { createPlexBot, startPolling } from './bot/create-bot';
import type { PlexEnvironment } from './config/environment';
import { lambdaOkResponse, lambdaUnauthorizedResponse, runtimeEnvironment } from './config/runtime';
import { CachedPlexAvailability } from './infrastructure/plex-availability';
import { imdbMetadataProvider } from './infrastructure/imdb';
import { PlexClient } from './infrastructure/plex-client';
import { LivePlexServerStatus } from './infrastructure/plex-server-status';
import { createDocument } from './infrastructure/google-document';
import { dynamoDocument } from './infrastructure/dynamo-document';
import { SheetMirror } from './infrastructure/sheet-mirror';
import { SheetRequestStore } from './infrastructure/sheet-request-store';
import { prepareUserAccess, SheetUserAccessStore } from './infrastructure/sheet-user-access';
import {
  prepareRecoveryControl,
  SheetRecoveryStateStore,
} from './infrastructure/sheet-recovery-control';
import {
  prepareRecoveryPanel,
  SheetRecoveryPanelStore,
} from './infrastructure/sheet-recovery-panel';
import { AwsRecoveryScheduler } from './infrastructure/aws-recovery-scheduler';
import type { FastRecoveryTick } from './domain/recovery-control';
import { authenticWebhook } from './domain/webhook-secret';
import { TmdbCatalog } from './infrastructure/tmdb-catalog';
import { createTitleCatalog } from './infrastructure/titles';

/** Disponibilità e stato del server condividono lo stesso client Plex. */
const plexServices = (config?: PlexEnvironment) => {
  if (!config) {
    return {};
  }
  const client = new PlexClient(config);
  return {
    plex: new CachedPlexAvailability(config, client),
    plexStatus: new LivePlexServerStatus(client),
  };
};

// Con DYNAMODB_TABLE il database è DynamoDB e Google Sheets ne riceve solo una copia.
const database = dynamoDocument();
const mirror =
  database && process.env.GOOGLE_SPREADSHEET_ID?.trim()
    ? new SheetMirror(database, createDocument)
    : undefined;

// TMDB richiede di mostrare il proprio logo: senza logo la chiave resta inutilizzata.
const tmdbToken = process.env.TMDB_ATTRIBUTION_LOGO_URL
  ? process.env.TMDB_READ_ACCESS_TOKEN
  : undefined;

// Il bot viene creato una volta per container Lambda e riutilizzato nelle invocazioni successive.
const bot = createPlexBot({
  token: runtimeEnvironment.token,
  botInfo: runtimeEnvironment.botInfo,
  logChannel: runtimeEnvironment.logChannel,
  donationUrl: runtimeEnvironment.donationUrl,
  simpleFlow: runtimeEnvironment.simpleFlow,
  titles: createTitleCatalog(tmdbToken),
  ...(database && {
    store: new SheetRequestStore(database),
    access: new SheetUserAccessStore(database),
  }),
  ...plexServices(runtimeEnvironment.plex),
  metadata: imdbMetadataProvider,
  tvCatalog: new TmdbCatalog(tmdbToken),
  tvAttributionLogoUrl: process.env.TMDB_ATTRIBUTION_LOGO_URL,
  tvFlowEnabled: process.env.TV_FLOW_ENABLED !== 'false',
  recoveryAdapters:
    process.env.RECOVERY_CLOCK_RULE && process.env.RECOVERY_CLOCK_FUNCTION
      ? {
          store: new SheetRecoveryStateStore(database),
          panelStore: new SheetRecoveryPanelStore(database),
          scheduler: new AwsRecoveryScheduler(
            process.env.RECOVERY_CLOCK_RULE,
            process.env.RECOVERY_CLOCK_FUNCTION
          ),
        }
      : undefined,
});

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
  await prepareUserAccess(database);
  await prepareRecoveryControl(database);
  await prepareRecoveryPanel(database);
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
