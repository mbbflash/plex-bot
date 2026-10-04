import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import { createPlexBot, startPolling } from './bot/create-bot';
import type { PlexEnvironment } from './config/environment';
import { lambdaOkResponse, runtimeEnvironment } from './config/runtime';
import { CachedPlexAvailability } from './infrastructure/plex-availability';
import { imdbMetadataProvider } from './infrastructure/imdb';
import { PlexClient } from './infrastructure/plex-client';
import { LivePlexServerStatus } from './infrastructure/plex-server-status';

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

// Il bot viene creato una volta per container Lambda e riutilizzato nelle invocazioni successive.
const bot = createPlexBot({
  token: runtimeEnvironment.token,
  botInfo: runtimeEnvironment.botInfo,
  logChannel: runtimeEnvironment.logChannel,
  ...plexServices(runtimeEnvironment.plex),
  metadata: imdbMetadataProvider,
});

if (runtimeEnvironment.polling) {
  // Non blocchiamo il caricamento del modulo mentre grammY avvia il polling locale.
  void startPolling(bot);
}

/** Adatta il body di API Gateway al formato Update atteso da grammY. */
export const handler = async (
  event: APIGatewayProxyEvent | { task: 'recover-request-logs' }
): Promise<APIGatewayProxyResult> => {
  if ('task' in event && event.task === 'recover-request-logs') {
    await bot.recoverLogs();
    return lambdaOkResponse;
  }
  if (!('body' in event)) {
    throw new Error('Unknown bot event');
  }
  const update = JSON.parse(event.body ?? '{}') as Update;
  await bot.handleUpdate(update);
  return lambdaOkResponse;
};
