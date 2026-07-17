import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { Update } from 'grammy/types';
import moment from 'moment';
import { createPlexBot, startPolling } from './bot/create-bot';
import { lambdaOkResponse, runtimeEnvironment, timeFormat } from './config/runtime';

moment.locale('it_IT');

const bot = createPlexBot({
  token: runtimeEnvironment.token,
  logChannel: runtimeEnvironment.logChannel,
  timeFormat,
});

if (runtimeEnvironment.polling) {
  void startPolling(bot);
}

let botInitialization: ReturnType<typeof bot.init> | undefined;

const initializeBot = async (): Promise<void> => {
  botInitialization ??= bot.init().catch((error: unknown) => {
    botInitialization = undefined;
    throw error;
  });
  await botInitialization;
};

/** AWS Lambda webhook adapter. */
export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  const update = JSON.parse(event.body ?? '{}') as Update;
  await initializeBot();
  await bot.handleUpdate(update);
  return lambdaOkResponse;
};
