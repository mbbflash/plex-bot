import type { PlexEnvironment } from '../src/config/environment';
import {
  imdbIdFromMetadata,
  CachedPlexAvailability,
  summarizeEpisodes,
} from '../src/infrastructure/plex-availability';
import type { PlexClient } from '../src/infrastructure/plex-client';

const config: PlexEnvironment = {
  baseUrl: 'https://plex.test',
  token: 'secret',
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
  episodes: jest.fn().mockResolvedValue([
    { parentIndex: 1, index: 2, addedAt: 1_800_000_000 },
    { parentIndex: 3, index: 104, addedAt: 1_700_000_000 },
    { parentIndex: 0, index: 1 },
  ]),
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
  ).toEqual({ kind: 'series', seasons: [], specials: 2, latestEpisode: undefined });
});

it('keeps movie copies separate and shares concurrent cache refreshes', async () => {
  const client = fakeClient();
  const availability = new CachedPlexAvailability(config, client as unknown as PlexClient);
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
  const availability = new CachedPlexAvailability(config, client as unknown as PlexClient);
  const result = await availability.find('tt7654321', 'series');
  await availability.find('tt7654321', 'series', { forceRefresh: true });
  expect(result).toMatchObject({
    status: 'present',
    entries: [{ details: { latestEpisode: { season: 3, episode: 104 } } }],
  });
  expect(client.verifyServer).toHaveBeenCalledTimes(2);
  expect(client.episodes).toHaveBeenCalledWith('show');
});

it('fails open with unknown and never reports absent on Plex errors', async () => {
  const client = fakeClient();
  client.verifyServer.mockRejectedValue(new Error('network with secret'));
  const availability = new CachedPlexAvailability(config, client as unknown as PlexClient);
  await expect(availability.find('tt1234567', 'movie')).resolves.toEqual({
    status: 'unknown',
    reason: 'invalid-response',
  });
});
