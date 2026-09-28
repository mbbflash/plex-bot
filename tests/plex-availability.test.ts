import type { PlexEnvironment } from '../src/config/environment';
import {
  imdbIdFromMetadata,
  CachedPlexAvailability,
  summarizeEpisodes,
} from '../src/infrastructure/plex-availability';
import type { PlexClient } from '../src/infrastructure/plex-client';
import { PlexClientError } from '../src/infrastructure/plex-client-error';

const config: PlexEnvironment = {
  baseUrl: 'https://plex.test',
  token: 'secret',
  discoveryToken: 'discovery-secret',
  allowRelay: false,
  machineId: 'machine',
  movieLibraryIds: ['1', '2'],
  showLibraryIds: ['3'],
};

const fakeClient = () => ({
  verifyServer: jest.fn().mockResolvedValue(undefined),
  validateSections: jest.fn().mockResolvedValue(
    new Map([
      ['1', { key: '1', title: 'Film A', type: 'movie' }],
      ['2', { key: '2', title: 'Film B', type: 'movie' }],
      ['3', { key: '3', title: 'Serie', type: 'show' }],
    ])
  ),
  sectionItems: jest
    .fn()
    .mockImplementation(async (id: string) =>
      id === '3'
        ? [{ ratingKey: 'show', Guid: [{ id: 'imdb://tt7654321' }] }]
        : [{ ratingKey: `movie-${id}`, addedAt: 1_700_000_000, Guid: [{ id: 'imdb://tt1234567' }] }]
    ),
  searchSection: jest.fn().mockResolvedValue([]),
  episodes: jest.fn().mockResolvedValue([
    { parentIndex: 1, index: 2, addedAt: 1_800_000_000 },
    { parentIndex: 3, index: 104, addedAt: 1_700_000_000 },
    { parentIndex: 0, index: 1 },
  ]),
});

const buildAvailability = (
  client: ReturnType<typeof fakeClient>,
  now: () => number = Date.now,
  policy: { budgetMs?: number; cooldownMs?: number; resultTtlMs?: number } = {},
  logger = jest.fn()
) =>
  new CachedPlexAvailability(config, client as unknown as PlexClient, {
    ttlMs: 10 * 60 * 1_000,
    now,
    policy,
    log: logger,
  });

it.each([
  [{ Guid: [{ id: 'imdb://tt1234567' }] }, 'tt1234567'],
  [{ guid: 'com.plexapp.agents.imdb://tt7654321?lang=it' }, 'tt7654321'],
  [{ title: 'Same title' }, undefined],
])('normalizes only IMDb GUIDs', (metadata, expected) => {
  expect(imdbIdFromMetadata(metadata)).toBe(expected);
});

it('summarizes numeric episodes, special count, and numeric maximum', () => {
  expect(
    summarizeEpisodes([
      { parentIndex: 1, index: 2, addedAt: 1_800_000_000 },
      { parentIndex: 3, index: 104, addedAt: 1_700_000_000 },
      { parentIndex: 0, index: 1 },
      { parentIndex: undefined, index: 99 },
    ])
  ).toMatchObject({
    seasons: [1, 3],
    specials: 1,
    seasonProgress: [
      { season: 0, episodeCount: 1, latestEpisode: { episode: 1 } },
      { season: 1, episodeCount: 1, latestEpisode: { episode: 2 } },
      { season: 3, episodeCount: 1, latestEpisode: { episode: 104 } },
    ],
    latestEpisode: { season: 3, episode: 104, addedAt: new Date(1_700_000_000_000) },
  });
});

it('handles special-only series and missing episode numbers', () => {
  expect(
    summarizeEpisodes([
      { parentIndex: 0, index: 1 },
      { parentIndex: 0, index: 2 },
      { parentIndex: 4 },
    ])
  ).toEqual({
    kind: 'series',
    seasons: [],
    specials: 2,
    seasonProgress: [
      {
        season: 0,
        episodeCount: 2,
        episodes: [1, 2],
        latestEpisode: { episode: 2, addedAt: undefined },
      },
      { season: 4, episodeCount: 0, episodes: [], latestEpisode: undefined },
    ],
    latestEpisode: undefined,
  });
});

it('lists sorted and unique episode indexes per season', () => {
  const details = summarizeEpisodes([
    { parentIndex: 3, index: 5 },
    { parentIndex: 3, index: 2 },
    { parentIndex: 3, index: 1 },
    { parentIndex: 3, index: 2 },
    { parentIndex: 3, index: 3 },
  ]);
  expect(details.seasonProgress).toEqual([
    expect.objectContaining({ season: 3, episodes: [1, 2, 3, 5] }),
  ]);
});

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

it('enforces one overall deadline and reuses the failure during cooldown', async () => {
  const client = fakeClient();
  client.verifyServer.mockImplementation(
    (signal?: AbortSignal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      })
  );
  const availability = buildAvailability(client, Date.now, { budgetMs: 10, cooldownMs: 60_000 });

  await expect(availability.find('tt1234567', 'movie')).resolves.toEqual({
    status: 'unknown',
    reason: 'timeout',
  });
  await expect(availability.find('tt7654321', 'series')).resolves.toEqual({
    status: 'unknown',
    reason: 'timeout',
  });
  expect(client.verifyServer).toHaveBeenCalledTimes(1);
});

it('retries after cooldown and clears the failure after success', async () => {
  let time = 0;
  const client = fakeClient();
  client.verifyServer
    .mockRejectedValueOnce(new PlexClientError('network'))
    .mockResolvedValue(undefined);
  const availability = buildAvailability(client, () => time, { cooldownMs: 60 });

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
  const availability = buildAvailability(client, Date.now, {}, logger);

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
