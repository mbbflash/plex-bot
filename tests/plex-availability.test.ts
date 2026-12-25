import { PlexClientError } from '../src/infrastructure/plex-client-error';
import { buildAvailability, config, fakeClient } from './support/plex-availability';

it('keeps movie copies separate and shares concurrent cache refreshes', async () => {
  const client = fakeClient();
  const availability = buildAvailability(client);
  const [first, second] = await Promise.all([
    availability.find('tt1234567', 'movie'),
    availability.find('tt1234567', 'movie'),
  ]);
  expect(first).toMatchObject({
    status: 'present',
    entries: [{ libraryTitle: 'Film A' }, { libraryTitle: 'Film B' }],
  });
  expect(second.status).toBe('present');
  expect(client.verifyServer).toHaveBeenCalledTimes(1);
  expect(client.episodes).not.toHaveBeenCalled();
});

it('loads episodes on demand for a present show and force refreshes inventory', async () => {
  const client = fakeClient();
  const availability = buildAvailability(client);
  const result = await availability.find('tt7654321', 'series');
  await availability.find('tt7654321', 'series', { forceRefresh: true });
  expect(result).toMatchObject({
    status: 'present',
    entries: [{ details: { latestEpisode: { season: 3, episode: 104 } } }],
  });
  expect(client.verifyServer).toHaveBeenCalledTimes(2);
  expect(client.episodes).toHaveBeenCalledWith('show', expect.any(AbortSignal));
});

it('fails open with unknown and never reports absent on Plex errors', async () => {
  const client = fakeClient();
  client.verifyServer.mockRejectedValue(new Error('network with secret'));
  const availability = buildAvailability(client);
  await expect(availability.find('tt1234567', 'movie')).resolves.toEqual({
    status: 'unknown',
    reason: 'invalid-response',
  });
});

it('uses title candidates only when their IMDb ID matches exactly', async () => {
  const client = fakeClient();
  client.searchSection.mockImplementation(async (id: string) =>
    id === '1'
      ? [
          { ratingKey: 'wrong', Guid: [{ id: 'imdb://tt0000001' }] },
          { ratingKey: 'avatar', Guid: [{ id: 'imdb://tt0499549' }] },
        ]
      : []
  );
  const availability = buildAvailability(client);

  await expect(availability.find('tt0499549', 'movie', { title: 'Avatar' })).resolves.toMatchObject(
    {
      status: 'present',
      entries: [{ libraryTitle: 'Film A' }],
    }
  );
  expect(client.searchSection).toHaveBeenCalledTimes(2);
  expect(client.searchSection.mock.calls.map(([id]) => id)).toEqual(['1', '2']);
  expect(client.sectionItems).not.toHaveBeenCalled();
});

it('falls back to the full inventory when title candidates do not prove presence', async () => {
  const client = fakeClient();
  client.searchSection.mockResolvedValue([
    { ratingKey: 'homonym', Guid: [{ id: 'imdb://tt0000001' }] },
  ]);
  const availability = buildAvailability(client);

  await expect(
    availability.find('tt1234567', 'movie', { title: 'Localized title' })
  ).resolves.toMatchObject({ status: 'present' });
  expect(client.sectionItems).toHaveBeenCalledTimes(3);
});

it('reports absent only after the authoritative inventory also has no match', async () => {
  const client = fakeClient();
  const availability = buildAvailability(client);

  await expect(availability.find('tt9999999', 'movie', { title: 'Missing' })).resolves.toEqual({
    status: 'absent',
  });
  expect(client.searchSection).toHaveBeenCalledTimes(2);
  expect(client.sectionItems).toHaveBeenCalledTimes(3);
});

it('searches only show libraries for a series fast path and loads episodes on demand', async () => {
  const client = fakeClient();
  client.searchSection.mockResolvedValue([
    { ratingKey: 'show-fast', Guid: [{ id: 'imdb://tt7654321' }] },
  ]);
  const availability = buildAvailability(client);

  await expect(
    availability.find('tt7654321', 'series', { title: 'A show' })
  ).resolves.toMatchObject({ status: 'present' });
  expect(client.searchSection).toHaveBeenCalledTimes(1);
  expect(client.searchSection.mock.calls[0][0]).toBe('3');
  expect(client.episodes).toHaveBeenCalledWith('show-fast', expect.any(AbortSignal));
});
it('retries after cooldown and clears the failure after success', async () => {
  let time = 0;
  const client = fakeClient();
  client.verifyServer
    .mockRejectedValueOnce(new PlexClientError('network'))
    .mockResolvedValue(undefined);
  const availability = buildAvailability(client, { now: () => time, policy: { cooldownMs: 60 } });

  await expect(availability.find('tt1234567', 'movie')).resolves.toEqual({
    status: 'unknown',
    reason: 'network',
  });
  time = 61;
  await expect(availability.find('tt1234567', 'movie')).resolves.toMatchObject({
    status: 'present',
  });
  expect(client.verifyServer).toHaveBeenCalledTimes(2);
});

it('reuses recent results and emits only sanitized diagnostics', async () => {
  const client = fakeClient();
  const logger = jest.fn();
  const availability = buildAvailability(client, { log: logger });

  await availability.find('tt9999999', 'movie');
  await availability.find('tt9999999', 'movie');

  expect(logger).toHaveBeenLastCalledWith(
    expect.objectContaining({ path: 'recent', status: 'absent' })
  );
  const diagnostic = JSON.stringify(logger.mock.calls);
  expect(diagnostic).not.toContain(config.token);
  expect(diagnostic).not.toContain(config.baseUrl);
  expect(diagnostic).not.toContain(config.machineId);
  expect(diagnostic).not.toContain('tt9999999');
});

it('skips recent results without reloading a valid inventory', async () => {
  const client = fakeClient();
  const availability = buildAvailability(client);

  await availability.find('tt7654321', 'series');
  await availability.find('tt7654321', 'series');
  expect(client.episodes).toHaveBeenCalledTimes(1);
  const inventoryLoads = client.sectionItems.mock.calls.length;

  await availability.find('tt7654321', 'series', { skipRecent: true });

  expect(client.episodes).toHaveBeenCalledTimes(2);
  expect(client.sectionItems).toHaveBeenCalledTimes(inventoryLoads);
});

it('keeps checking other titles when one title cannot be read', async () => {
  const client = fakeClient();
  client.episodes.mockRejectedValue(new PlexClientError('invalid-response'));
  const availability = buildAvailability(client);
  await expect(availability.find('tt7654321', 'series')).resolves.toMatchObject({
    status: 'unknown',
  });
  await expect(availability.find('tt1234567', 'movie')).resolves.toMatchObject({
    status: 'present',
  });
  await availability.find('tt7654321', 'series');
  expect(client.episodes).toHaveBeenCalledTimes(1);
});
