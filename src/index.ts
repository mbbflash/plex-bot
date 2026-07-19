import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import { createPlexBot, startPolling } from './bot/create-bot';
import { lambdaOkResponse, runtimeEnvironment } from './config/runtime';
import { CachedPlexAvailability } from './infrastructure/plex-availability';
import { imdbMetadataProvider } from './infrastructure/imdb';
import { PlexClient } from './infrastructure/plex-client';
import { LivePlexServerStatus } from './infrastructure/plex-server-status';

const plexClient = runtimeEnvironment.plex ? new PlexClient(runtimeEnvironment.plex) : undefined;

// Il bot viene creato una volta per container Lambda e riutilizzato nelle invocazioni successive.
const bot = createPlexBot({
  token: runtimeEnvironment.token,
  botInfo: runtimeEnvironment.botInfo,
  logChannel: runtimeEnvironment.logChannel,
  plex:
    runtimeEnvironment.plex && plexClient
      ? new CachedPlexAvailability(runtimeEnvironment.plex, plexClient)
      : undefined,
  plexStatus: plexClient ? new LivePlexServerStatus(plexClient) : undefined,
  metadata: imdbMetadataProvider,
});

if (runtimeEnvironment.polling) {
  // Non blocchiamo il caricamento del modulo mentre grammY avvia il polling locale.
  void startPolling(bot);
}

/** Adatta il body di API Gateway al formato Update atteso da grammY. */
export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const update = JSON.parse(event.body ?? '{}') as Update;
  await bot.handleUpdate(update);
  return lambdaOkResponse;
};
