import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import { createPlexBot, startPolling } from './bot/create-bot';
import { lambdaOkResponse, runtimeEnvironment } from './config/runtime';
import { CachedPlexAvailability } from './infrastructure/plex-availability';
import { createLocalizedMetadataProvider } from './infrastructure/tmdb-metadata';

// Il bot viene creato una volta per container Lambda e riutilizzato nelle invocazioni successive.
const bot = createPlexBot({
  token: runtimeEnvironment.token,
  botInfo: runtimeEnvironment.botInfo,
  logChannel: runtimeEnvironment.logChannel,
  plex: runtimeEnvironment.plex ? new CachedPlexAvailability(runtimeEnvironment.plex) : undefined,
  metadata: createLocalizedMetadataProvider(runtimeEnvironment.tmdb),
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
