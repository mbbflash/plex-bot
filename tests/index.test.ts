jest.mock('../src/bot/create-bot', () => ({
  createPlexBot: jest.fn(() => ({
    init: jest.fn(),
    handleUpdate: jest.fn().mockResolvedValue(undefined),
    recoverLogs: jest.fn().mockResolvedValue(undefined),
    fastRecovery: jest.fn().mockResolvedValue(undefined),
  })),
  startPolling: jest.fn(),
}));

jest.mock('../src/config/runtime', () => ({
  lambdaUnauthorizedResponse: { statusCode: 401, body: '{"ok":false}' },
  lambdaOkResponse: { statusCode: 200, body: '{"ok":true}' },
  runtimeEnvironment: {
    token: 'production-token',
    botInfo: { id: 1, is_bot: true, first_name: 'Plex Bot', username: 'plex_bot' },
    logChannel: '-100123',
    webhookSecret: 'test-webhook-secret-of-32-chars-x',
    polling: false,
    plex: {
      baseUrl: 'https://plex.test',
      token: 'server-token',
      discoveryToken: 'discovery-token',
      allowRelay: false,
      machineId: 'machine',
      movieLibraryIds: ['1'],
      showLibraryIds: ['2'],
    },
  },
}));

jest.mock('../src/infrastructure/plex-client', () => ({
  PlexClient: jest.fn(() => ({ probeServer: jest.fn() })),
}));

jest.mock('../src/infrastructure/plex-availability', () => ({
  CachedPlexAvailability: jest.fn(() => ({ find: jest.fn() })),
}));

jest.mock('../src/infrastructure/plex-server-status', () => ({
  LivePlexServerStatus: jest.fn(() => ({ check: jest.fn() })),
}));

import type { APIGatewayProxyEvent } from 'aws-lambda';
import { createPlexBot } from '../src/bot/create-bot';
import { runtimeEnvironment } from '../src/config/runtime';
import { handler } from '../src/index';
import { CachedPlexAvailability } from '../src/infrastructure/plex-availability';
import { PlexClient } from '../src/infrastructure/plex-client';
import { LivePlexServerStatus } from '../src/infrastructure/plex-server-status';

const bot = jest.mocked(createPlexBot).mock.results[0].value;
const init = jest.mocked(bot.init);
const handleUpdate = jest.mocked(bot.handleUpdate);
const sharedClient = jest.mocked(PlexClient).mock.results[0].value;
const availability = jest.mocked(CachedPlexAvailability).mock.results[0].value;
const status = jest.mocked(LivePlexServerStatus).mock.results[0].value;
const availabilityArguments = jest.mocked(CachedPlexAvailability).mock.calls[0];
const statusArguments = jest.mocked(LivePlexServerStatus).mock.calls[0];
const botOptions = jest.mocked(createPlexBot).mock.calls[0][0];

const secretHeaders = { 'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret-of-32-chars-x' };
const event = (
  body: unknown,
  headers: Record<string, string> | null = secretHeaders
): APIGatewayProxyEvent => ({ body: JSON.stringify(body), headers }) as APIGatewayProxyEvent;

it.each<Record<string, string> | null>([
  null,
  {},
  { 'X-Telegram-Bot-Api-Secret-Token': '' },
  { 'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret-of-32-chars-y' },
])('rejects updates without the webhook secret: %j', async (headers) => {
  const response = await handler(event({ update_id: 1, message: { text: '/start' } }, headers));
  expect(response.statusCode).toBe(401);
  expect(handleUpdate).not.toHaveBeenCalled();
});

it('does not let an HTTP body impersonate a scheduled task', async () => {
  await handler(event({ task: 'recover-request-logs' }, {}));
  expect(bot.recoverLogs).not.toHaveBeenCalled();
});

it('accepts the secret header regardless of its case', async () => {
  const headers = { 'x-telegram-bot-api-secret-token': 'test-webhook-secret-of-32-chars-x' };
  expect((await handler(event({ update_id: 1 }, headers))).statusCode).toBe(200);
});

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

it('shares one Plex client between availability and status services', () => {
  expect(availabilityArguments).toEqual([
    runtimeEnvironment.plex,
    sharedClient,
    { storage: undefined },
  ]);
  expect(statusArguments).toEqual([sharedClient]);
  expect(botOptions).toEqual(expect.objectContaining({ plex: availability, plexStatus: status }));
});

it('routes scheduled recovery separately from Telegram updates', async () => {
  await handler({ task: 'recover-request-logs' });
  expect(bot.recoverLogs).toHaveBeenCalledTimes(1);
  expect(handleUpdate).not.toHaveBeenCalled();
});

it('routes fast clock ticks through the bot recovery entrypoint', async () => {
  const tick = {
    task: 'fast-recover-request-logs' as const,
    time: '2026-10-04T20:00:00Z',
    tick: 1,
  };
  await handler(tick);
  expect(bot.fastRecovery).toHaveBeenCalledWith(tick);
  expect(handleUpdate).not.toHaveBeenCalled();
});
jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

it('gives the platform log an error without personal data', async () => {
  const error = Object.assign(new Error('testo privato'), { ctx: { token: 'production-token' } });
  jest.mocked(handleUpdate).mockRejectedValueOnce(error);
  const failure = await handler(event({ update_id: 3 })).catch((reason: unknown) => reason);
  expect(failure).toBeInstanceOf(Error);
  expect(Object.keys(failure as Error)).toEqual([]);
  expect((failure as Error).stack).not.toMatch(/privato|production-token/);
});
