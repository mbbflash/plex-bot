import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import moment from 'moment';
import { createPlexBot, startPolling } from './bot/create-bot';
import { lambdaOkResponse, runtimeEnvironment, timeFormat } from './config/runtime';
import { CachedPlexAvailability } from './infrastructure/plex-availability';

moment.locale('it_IT');

// Il bot viene creato una volta per container Lambda e riutilizzato nelle invocazioni successive.
const bot = createPlexBot({
  token: runtimeEnvironment.token,
  botInfo: runtimeEnvironment.botInfo,
  logChannel: runtimeEnvironment.logChannel,
  timeFormat,
  plex: runtimeEnvironment.plex ? new CachedPlexAvailability(runtimeEnvironment.plex) : undefined,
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
