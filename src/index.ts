import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import { createPlexBot, startPolling } from './bot/create-bot';
import { lambdaOkResponse, runtimeEnvironment } from './config/runtime';
import { CachedPlexAvailability } from './infrastructure/plex-availability';

const bot = createPlexBot({
  token: runtimeEnvironment.token,
  botInfo: runtimeEnvironment.botInfo,
  logChannel: runtimeEnvironment.logChannel,
  plex: runtimeEnvironment.plex ? new CachedPlexAvailability(runtimeEnvironment.plex) : undefined,
});

if (runtimeEnvironment.polling) {
  void startPolling(bot);
}

/** AWS Lambda webhook adapter. */
export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const update = JSON.parse(event.body ?? '{}') as Update;
  await bot.handleUpdate(update);
  return lambdaOkResponse;
};
