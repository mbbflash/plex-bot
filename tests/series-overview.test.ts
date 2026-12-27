import type { AvailabilityResult, PlexAvailabilityEntry } from '../src/domain/plex-availability';
import { latestUpload, seasonState } from '../src/domain/series-overview';

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

const library = (libraryId: string, seasons: Record<number, number[]>): PlexAvailabilityEntry => ({
  libraryId,
  libraryTitle: libraryId,
  details: {
    kind: 'series',
    seasons: Object.keys(seasons)
      .map(Number)
      .filter((season) => season > 0),
    specials: seasons[0]?.length ?? 0,
    seasonProgress: Object.entries(seasons).map(([season, episodes]) => ({
      season: Number(season),
      episodeCount: episodes.length,
      episodes,
      latestEpisode: episodes.length > 0 ? { episode: Math.max(...episodes) } : undefined,
    })),
  },
});

const present = (...entries: PlexAvailabilityEntry[]): AvailabilityResult => ({
  status: 'present',
  entries,
});

describe('seasonState', () => {
  it('reports a season without holes', () => {
    expect(seasonState(present(library('a', { 1: range(1, 7) })), 1)).toEqual({
      kind: 'present',
      season: 1,
      episodes: range(1, 7),
      missing: [],
      latest: 7,
    });
  });

  it('detects holes, including a missing first episode', () => {
    expect(seasonState(present(library('a', { 3: [1, 2, 3, 5, 6] })), 3)).toMatchObject({
      missing: [4],
      latest: 6,
    });
    expect(seasonState(present(library('a', { 2: range(2, 6) })), 2)).toMatchObject({
      missing: [1],
    });
  });

  it('merges episodes across libraries', () => {
    const result = present(library('a', { 1: [1, 2, 3, 5] }), library('b', { 1: [4] }));
    expect(seasonState(result, 1)).toMatchObject({ missing: [], episodes: range(1, 5) });
  });

  it('distinguishes absent and unnumbered seasons', () => {
    const result = present(library('a', { 1: range(1, 3), 2: [] }));
    expect(seasonState(result, 2)).toEqual({ kind: 'unnumbered', season: 2 });
    expect(seasonState(result, 4)).toEqual({ kind: 'absent', season: 4 });
    expect(seasonState({ status: 'absent' }, 1)).toEqual({ kind: 'absent', season: 1 });
  });
});

/** Libreria che arriva a `SxxEyy` in ogni stagione indicata, con la data dell'ultimo episodio. */
const dated = (
  libraryId: string,
  seasons: Record<number, { latest: number; addedAt?: Date }>
): PlexAvailabilityEntry => {
  const entries = Object.entries(seasons).map(([season, value]) => ({
    season: Number(season),
    ...value,
  }));
  const regular = entries.filter(({ season }) => season > 0).at(-1);
  return {
    libraryId,
    libraryTitle: libraryId,
    details: {
      kind: 'series',
      seasons: entries.map(({ season }) => season).filter((season) => season > 0),
      specials: seasons[0]?.latest ?? 0,
      seasonProgress: entries.map(({ season, latest, addedAt }) => ({
        season,
        episodeCount: latest,
        episodes: range(1, latest),
        latestEpisode: { episode: latest, addedAt },
      })),
      ...(regular
        ? {
            latestEpisode: {
              season: regular.season,
              episode: regular.latest,
              addedAt: regular.addedAt,
            },
          }
        : {}),
    },
  };
};

const sep10 = new Date('2026-09-10T20:00:00Z');
const sep12 = new Date('2026-09-12T20:00:00Z');

describe('latestUpload', () => {
  it('picks the numerically latest episode, not the most recently added one', () => {
    const result = present(
      dated('a', { 1: { latest: 10, addedAt: sep12 }, 2: { latest: 7, addedAt: sep10 } })
    );
    expect(latestUpload(result)).toEqual({ season: 2, episode: 7, addedAt: sep10 });
  });

  it('uses the library with the most advanced episode', () => {
    const result = present(
      dated('a', { 2: { latest: 5, addedAt: sep10 } }),
      dated('b', { 2: { latest: 7, addedAt: sep12 } })
    );
    expect(latestUpload(result)).toEqual({ season: 2, episode: 7, addedAt: sep12 });
  });

  it('uses the earliest date when libraries share the same episode', () => {
    const result = present(
      dated('a', { 2: { latest: 7, addedAt: sep12 } }),
      dated('b', { 2: { latest: 7, addedAt: sep10 } }),
      dated('c', { 2: { latest: 7 } })
    );
    expect(latestUpload(result)?.addedAt).toBe(sep10);
  });

  it('returns nothing without a valid date, for specials only, or when not present', () => {
    expect(latestUpload(present(dated('a', { 1: { latest: 7 } })))).toBeUndefined();
    expect(
      latestUpload(present(dated('a', { 1: { latest: 7, addedAt: new Date(Number.NaN) } })))
    ).toBeUndefined();
    expect(latestUpload(present(dated('a', { 0: { latest: 2, addedAt: sep10 } })))).toBeUndefined();
    expect(latestUpload({ status: 'absent' })).toBeUndefined();
  });
});
