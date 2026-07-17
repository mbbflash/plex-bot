jest.mock('../src/bot/create-bot', () => ({
  createPlexBot: jest.fn(() => ({
    init: jest.fn(),
    handleUpdate: jest.fn().mockResolvedValue(undefined),
  })),
  startPolling: jest.fn(),
}));

jest.mock('../src/config/runtime', () => ({
  lambdaOkResponse: { statusCode: 200, body: '{"ok":true}' },
  runtimeEnvironment: {
    token: 'production-token',
    botInfo: { id: 1, is_bot: true, first_name: 'Plex Bot', username: 'plex_bot' },
    logChannel: '-100123',
    polling: false,
  },
  timeFormat: 'DD MMMM YYYY @ HH:mm',
}));

import type { APIGatewayProxyEvent } from 'aws-lambda';
import { createPlexBot } from '../src/bot/create-bot';
import { handler } from '../src/index';

const bot = jest.mocked(createPlexBot).mock.results[0].value;
const init = jest.mocked(bot.init);
const handleUpdate = jest.mocked(bot.handleUpdate);

const event = (body: unknown): APIGatewayProxyEvent =>
  ({ body: JSON.stringify(body) }) as APIGatewayProxyEvent;

it('uses cached bot info and handles Lambda updates without runtime initialization', async () => {
  const firstUpdate = { update_id: 1, message: { text: '/start' } };
  const secondUpdate = { update_id: 2, message: { text: '/richieste' } };

  await expect(handler(event(firstUpdate))).resolves.toEqual({
    statusCode: 200,
    body: '{"ok":true}',
  });
  await expect(handler(event(secondUpdate))).resolves.toEqual({
    statusCode: 200,
    body: '{"ok":true}',
  });

  expect(init).not.toHaveBeenCalled();
  expect(handleUpdate).toHaveBeenNthCalledWith(1, firstUpdate);
  expect(handleUpdate).toHaveBeenNthCalledWith(2, secondUpdate);
});
