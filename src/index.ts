import type { APIGatewayProxyCallback, APIGatewayProxyEvent, Context } from 'aws-lambda';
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

/** AWS Lambda webhook adapter. Telegram work continues after the immediate acknowledgement. */
export const handler = (
  event: APIGatewayProxyEvent,
  _context: Context,
  callback: APIGatewayProxyCallback
): void => {
  callback(null, lambdaOkResponse);
  const update = JSON.parse(event.body ?? '{}') as Update;
  void bot.handleUpdate(update);
};
