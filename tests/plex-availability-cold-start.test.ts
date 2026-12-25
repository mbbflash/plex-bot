import { PlexClientError } from '../src/infrastructure/plex-client-error';
import {
  buildAvailability,
  fakeClient,
  gate,
  hangUntilAborted,
  settle,
} from './support/plex-availability';

const HOUR = 3_600_000;
const memory = () => {
  let saved: string | undefined;
  return {
    load: () => saved,
    save: (value: string) => {
      saved = value;
    },
  };
};

it('enforces one overall deadline and lets later checks join the pending refresh', async () => {
  const client = fakeClient();
  client.verifyServer.mockImplementation(hangUntilAborted);
  const logger = jest.fn();
  const availability = buildAvailability(client, {
    policy: { budgetMs: 10, refreshBudgetMs: 200 },
    log: logger,
  });

  await expect(availability.find('tt1234567', 'movie')).resolves.toEqual({
    status: 'unknown',
    reason: 'timeout',
  });
  await expect(availability.find('tt7654321', 'series')).resolves.toEqual({
    status: 'unknown',
    reason: 'timeout',
  });
  expect(client.verifyServer).toHaveBeenCalledTimes(1);
  expect(logger).toHaveBeenLastCalledWith(
    expect.objectContaining({ path: 'inventory', reason: 'timeout', awaitedRefresh: true })
  );
});

it('caches an inventory refresh that outlives the check that started it', async () => {
  const client = fakeClient();
  const plex = gate();
  const loadSection = client.sectionItems.getMockImplementation()!;
  client.sectionItems.mockImplementation(async (id: string) => {
    await plex.promise;
    return loadSection(id);
  });
  const refreshLogger = jest.fn();
  const availability = buildAvailability(client, {
    policy: { budgetMs: 10 },
    logRefresh: refreshLogger,
  });

  await expect(availability.find('tt7654321', 'series')).resolves.toEqual({
    status: 'unknown',
    reason: 'timeout',
  });
  // Nessun cooldown: il controllo successivo si aggancia all'aggiornamento ancora in corso.
  const second = availability.find('tt1234567', 'movie');
  plex.open();
  await expect(second).resolves.toMatchObject({ status: 'present' });
  await settle();
  const loads = client.sectionItems.mock.calls.length;

  await expect(availability.find('tt7654321', 'series')).resolves.toMatchObject({
    status: 'present',
  });
  expect(client.verifyServer).toHaveBeenCalledTimes(1);
  expect(client.sectionItems).toHaveBeenCalledTimes(loads);
  expect(refreshLogger).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'ok', movies: 1, series: 1 })
  );
});

it('records a failed background refresh without unhandled rejections', async () => {
  let time = 0;
  const client = fakeClient();
  const plex = gate();
  client.verifyServer.mockImplementation(() => plex.promise);
  const unhandled = jest.fn();
  process.on('unhandledRejection', unhandled);
  const refreshLogger = jest.fn();
  const availability = buildAvailability(client, {
    now: () => time,
    policy: { budgetMs: 10 },
    logRefresh: refreshLogger,
  });

  try {
    await expect(availability.find('tt1234567', 'movie')).resolves.toMatchObject({
      reason: 'timeout',
    });
    plex.fail(new PlexClientError('network'));
    await settle();
    await settle();

    expect(unhandled).not.toHaveBeenCalled();
    expect(refreshLogger).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', reason: 'network' })
    );
    time = 59_000;
    await expect(availability.find('tt1234567', 'movie')).resolves.toEqual({
      status: 'unknown',
      reason: 'network',
    });
    expect(client.verifyServer).toHaveBeenCalledTimes(1);
  } finally {
    process.off('unhandledRejection', unhandled);
  }
});

it('applies the short cooldown to a timeout with a warm inventory', async () => {
  let time = 0;
  const client = fakeClient();
  const logger = jest.fn();
  const availability = buildAvailability(client, {
    now: () => time,
    policy: { budgetMs: 10 },
    log: logger,
  });
  await availability.find('tt1234567', 'movie');
  client.episodes.mockImplementation((_key: string, signal?: AbortSignal) =>
    hangUntilAborted(signal)
  );

  await expect(availability.find('tt7654321', 'series')).resolves.toEqual({
    status: 'unknown',
    reason: 'timeout',
  });
  time = 14_999;
  await availability.find('tt7654321', 'series');
  expect(logger).toHaveBeenLastCalledWith(expect.objectContaining({ path: 'cooldown' }));
  expect(client.episodes).toHaveBeenCalledTimes(1);

  client.episodes.mockResolvedValue([]);
  time = 15_000;
  await expect(availability.find('tt7654321', 'series')).resolves.toMatchObject({
    status: 'present',
  });
  expect(logger).toHaveBeenLastCalledWith(
    expect.objectContaining({ path: 'inventory', awaitedRefresh: false })
  );
});

it('falls back to the inventory when only the title search fails', async () => {
  const client = fakeClient();
  client.searchSection.mockRejectedValue(new PlexClientError('network'));
  const availability = buildAvailability(client);

  await expect(availability.find('tt1234567', 'movie', { title: 'Avatar' })).resolves.toMatchObject(
    { status: 'present' }
  );
  expect(client.sectionItems).toHaveBeenCalledTimes(3);
});

it('still fails when the fast path cannot validate the libraries', async () => {
  const client = fakeClient();
  client.validateSections.mockRejectedValue(new PlexClientError('invalid-library'));
  const availability = buildAvailability(client);

  await expect(availability.find('tt1234567', 'movie', { title: 'Avatar' })).resolves.toEqual({
    status: 'unknown',
    reason: 'invalid-library',
  });
  expect(client.searchSection).not.toHaveBeenCalled();
});

it('answers from the last inventory while reading a new one', async () => {
  let time = 0;
  const client = fakeClient();
  const options = { now: () => time, ttlMs: 24 * HOUR, storage: memory() };
  await buildAvailability(client, options).refresh();
  // Dopo un riavvio l'ultima lettura è nel database.
  const availability = buildAvailability(client, options);
  time = HOUR / 2;
  await availability.find('tt7654321', 'series');
  expect(client.sectionItems).toHaveBeenCalledTimes(3);

  time = HOUR;
  const plex = gate();
  client.validateSections.mockImplementationOnce(() => plex.promise);
  await expect(availability.find('tt9999999', 'movie')).resolves.toEqual({ status: 'absent' });
  await expect(availability.find('tt1234567', 'movie')).resolves.toMatchObject({
    status: 'present',
  });
  expect(client.validateSections).toHaveBeenCalledTimes(2);
  plex.fail(new PlexClientError('timeout'));
  await settle();

  time = 25 * HOUR;
  client.verifyServer.mockRejectedValue(new PlexClientError('network'));
  await expect(availability.find('tt5555555', 'movie')).resolves.toMatchObject({
    status: 'unknown',
  });
});

it('reads the library again when a known title disappeared', async () => {
  let time = 0;
  const client = fakeClient();
  const availability = buildAvailability(client, { now: () => time, ttlMs: HOUR });
  await availability.refresh();
  client.episodes.mockRejectedValue(new PlexClientError('http'));
  time = 60_000;
  await expect(availability.find('tt7654321', 'series')).resolves.toMatchObject({
    status: 'unknown',
  });
  expect(client.verifyServer).toHaveBeenCalledTimes(1);
  time = 9 * 60_000;
  const strict = { skipRecent: true };
  await availability.find('tt7654321', 'series', strict);
  expect(client.verifyServer).toHaveBeenCalledTimes(1);
  time = 11 * 60_000;
  await availability.find('tt7654321', 'series', strict);
  expect(client.verifyServer).toHaveBeenCalledTimes(2);
});

it('never throws when the early read fails', async () => {
  const client = fakeClient();
  client.verifyServer.mockRejectedValue(new PlexClientError('network'));
  await expect(buildAvailability(client).refresh()).resolves.toBeUndefined();
});
