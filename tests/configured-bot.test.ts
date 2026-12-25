jest.mock('../src/bot/create-bot', () => ({ createPlexBot: jest.fn() }));
jest.mock('../src/infrastructure/plex-client', () => ({ PlexClient: jest.fn() }));
jest.mock('../src/infrastructure/plex-availability', () => ({ CachedPlexAvailability: jest.fn() }));
jest.mock('../src/infrastructure/plex-server-status', () => ({ LivePlexServerStatus: jest.fn() }));

import { createPlexBot } from '../src/bot/create-bot';
import type { Environment } from '../src/config/environment';
import { configuredBot, prepareTables } from '../src/configured-bot';
import { CachedPlexAvailability } from '../src/infrastructure/plex-availability';
import { PlexClient } from '../src/infrastructure/plex-client';
import { LivePlexServerStatus } from '../src/infrastructure/plex-server-status';
import { memoryDatabase } from './support/memory-database';

const environment = { token: '99:test', logChannel: '-1', plex: {} } as Environment;

it('shares one Plex client between availability and status services', () => {
  configuredBot(environment, memoryDatabase().database);
  const [client] = jest.mocked(PlexClient).mock.instances;
  expect(PlexClient).toHaveBeenCalledTimes(1);
  expect(jest.mocked(CachedPlexAvailability).mock.calls[0][1]).toBe(client);
  expect(jest.mocked(LivePlexServerStatus).mock.calls[0][0]).toBe(client);
  expect(createPlexBot).toHaveBeenCalledWith(
    expect.objectContaining({
      plex: jest.mocked(CachedPlexAvailability).mock.instances[0],
      plexStatus: jest.mocked(LivePlexServerStatus).mock.instances[0],
    })
  );
});

it('prepares an empty database once and keeps what it finds later', async () => {
  const { database, rows } = memoryDatabase();
  await prepareTables(database);
  const before = JSON.stringify([rows('bot_panels'), rows('bot_control')]);
  await prepareTables(database);
  expect(JSON.stringify([rows('bot_panels'), rows('bot_control')])).toBe(before);
});
