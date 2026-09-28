import { imdbIdFromMetadata, summarizeEpisodes } from '../src/infrastructure/plex-metadata';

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
