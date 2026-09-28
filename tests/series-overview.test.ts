import type { AvailabilityResult, PlexAvailabilityEntry } from '../src/domain/plex-availability';
import {
  formatMissingEpisodes,
  formatSeasonLine,
  latestUpload,
  neutralSeasonGrid,
  seasonLatestUpload,
  seasonGrid,
  seasonRequestKind,
  seasonState,
  seriesActions,
} from '../src/domain/series-overview';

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

describe('seasonGrid', () => {
  it('lists seasons up to the next one', () => {
    const result = present(library('a', { 1: range(1, 10), 3: range(1, 9) }));
    expect(seasonGrid(result)).toEqual([1, 2, 3, 4]);
  });

  it('keeps only the twelve most recent seasons', () => {
    const seasons = Object.fromEntries(range(1, 35).map((season) => [season, [1]]));
    expect(seasonGrid(present(library('a', seasons)))).toEqual(range(25, 36));
  });

  it('proposes only S01 for a specials-only series', () => {
    expect(seasonGrid(present(library('a', { 0: [1, 2] })))).toEqual([1]);
  });

  it('offers a neutral grid from S01 to S08', () => {
    expect(neutralSeasonGrid()).toEqual(range(1, 8));
  });
});

describe('formatMissingEpisodes', () => {
  it('lists at most ten episodes', () => {
    expect(formatMissingEpisodes([4])).toBe('E04');
    expect(formatMissingEpisodes(range(2, 19))).toBe(
      'E02, E03, E04, E05, E06, E07, E08, E09, E10, E11 e altri 8'
    );
  });
});

describe('seasonRequestKind', () => {
  const result = present(library('a', { 1: range(1, 7), 3: [1, 2, 3, 5, 6, 7, 8, 9], 4: [] }));

  it.each([
    [1, '🔄 nuovi episodi dopo E07'],
    [3, '⚠️ episodi mancanti: E04'],
    [4, '❔ copertura non verificabile'],
    [5, '🆕 stagione non presente'],
  ])('describes season %i', (season, expected) => {
    expect(seasonRequestKind(result, season)).toBe(expected);
  });

  it('stays neutral when Plex is unknown', () => {
    expect(seasonRequestKind({ status: 'unknown', reason: 'timeout' }, 1)).toBe(
      '❔ copertura non verificabile'
    );
  });
});

describe('formatSeasonLine', () => {
  const result = present(library('a', { 1: range(1, 7), 3: [1, 2, 3, 5, 7], 4: [] }));

  it.each([
    [1, 'S01 · E01–E07'],
    [2, 'S02 · non presente'],
    [3, 'S03 · fino a E07, mancano E04, E06'],
    [4, 'S04 · presente'],
  ])('describes season %i', (season, expected) => {
    expect(formatSeasonLine(seasonState(result, season))).toBe(expected);
  });

  it('uses the singular for a single missing episode', () => {
    const single = present(library('a', { 3: [1, 2, 3, 5, 6, 7, 8, 9] }));
    expect(formatSeasonLine(seasonState(single, 3))).toBe('S03 · fino a E09, manca E04');
  });
});

const kinds = (result: AvailabilityResult) =>
  seriesActions(result).map((action) =>
    action.kind === 'latest' ? `latest:${action.state.season}` : `${action.kind}:${action.season}`
  );

describe('seriesActions', () => {
  it('offers only the shortcut and the next season when nothing is missing', () => {
    expect(kinds(present(library('a', { 1: range(1, 7) })))).toEqual(['latest:1', 'next:2']);
  });

  it('orders holes before absent seasons and the next season last', () => {
    const result = present(library('a', { 1: [1, 2, 4], 3: range(1, 5), 4: [1, 3], 5: [1] }));
    expect(kinds(result)).toEqual(['latest:5', 'missing:1', 'missing:4', 'absent:2', 'next:6']);
  });

  it('proposes S01 for a specials-only series', () => {
    expect(kinds(present(library('a', { 0: [1] })))).toEqual(['next:1']);
  });

  it('limits actions to the most recent seasons', () => {
    const seasons = Object.fromEntries(range(1, 35).map((season) => [season, [2]]));
    expect(kinds(present(library('a', seasons)))).toEqual([
      'latest:35',
      ...range(25, 34).map((season) => `missing:${season}`),
      'next:36',
    ]);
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

describe('seasonLatestUpload', () => {
  it('dates the latest episode of the season across libraries', () => {
    const result = present(
      dated('a', { 1: { latest: 7, addedAt: sep12 } }),
      dated('b', { 1: { latest: 7, addedAt: sep10 } }),
      dated('c', { 1: { latest: 5, addedAt: new Date('2020-01-01T00:00:00Z') } })
    );
    expect(seasonLatestUpload(result, 1)).toEqual({ episode: 7, addedAt: sep10 });
  });

  it('returns nothing for absent seasons or missing dates', () => {
    const result = present(dated('a', { 1: { latest: 7 } }));
    expect(seasonLatestUpload(result, 1)).toBeUndefined();
    expect(seasonLatestUpload(result, 2)).toBeUndefined();
    expect(seasonLatestUpload({ status: 'unknown', reason: 'timeout' }, 1)).toBeUndefined();
  });
});

describe('seasonRequestKind with upload dates', () => {
  const now = new Date('2026-09-13T02:30:00Z');

  it('adds the age of the latest episode to new-episode requests', () => {
    const result = present(dated('a', { 1: { latest: 7, addedAt: sep10 } }));
    expect(seasonRequestKind(result, 1, now)).toBe(
      '🔄 nuovi episodi dopo E07 (caricato 2 giorni e 6 ore fa)'
    );
  });

  it('leaves missing-episode requests unchanged', () => {
    const entry = dated('a', { 3: { latest: 9, addedAt: sep10 } });
    if (entry.details.kind === 'series') {
      entry.details.seasonProgress[0].episodes = [1, 2, 3, 5, 6, 7, 8, 9];
    }
    expect(seasonRequestKind(present(entry), 3, now)).toBe('⚠️ episodi mancanti: E04');
  });
});
