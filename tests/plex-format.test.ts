import {
  formatAddedAt,
  formatAvailability,
  formatElapsed,
  formatSeasonCoverage,
  formatUploadDate,
  latestRegularSeason,
  plexSince,
} from '../src/domain/plex-format';
import { formatEpisodeCode } from '../src/domain/episode-code';

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

it('formats Italian absolute and relative dates in Europe/Rome', () => {
  expect(
    formatAddedAt(new Date('2024-12-21T23:30:00Z'), new Date('2024-12-23T00:00:00Z'))
  ).toContain('22 dicembre 2024');
});

describe('formatElapsed', () => {
  const now = new Date('2026-09-29T12:00:00Z');
  const ago = (ms: number) => new Date(now.valueOf() - ms);
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it.each([
    [-5_000, 'pochi istanti fa'],
    [30_000, 'pochi istanti fa'],
    [MINUTE, '1 minuto fa'],
    [25 * MINUTE + 40_000, '25 minuti fa'],
    [HOUR + 10 * MINUTE, '1 ora fa'],
    [6 * HOUR, '6 ore fa'],
    [DAY + 6 * HOUR + 30 * MINUTE, '1 giorno e 6 ore fa'],
    [2 * DAY + HOUR, '2 giorni e 1 ora fa'],
    [3 * DAY + 20 * MINUTE, '3 giorni fa'],
    [17 * DAY + 5 * HOUR, '17 giorni fa'],
    [59 * DAY, '59 giorni fa'],
    [60 * DAY, '1 mese fa'],
    [150 * DAY, '4 mesi fa'],
    [365 * DAY, '11 mesi fa'],
    [366 * DAY, '1 anno fa'],
    [Math.ceil(104 * 30.44) * DAY, '8 anni fa'],
  ])('describes %i ms ago', (elapsed, expected) => {
    expect(formatElapsed(ago(elapsed), now)).toBe(expected);
  });
});

describe('formatUploadDate', () => {
  const now = new Date('2026-09-29T12:00:00Z');

  it('adds the Rome time within the first week', () => {
    expect(formatUploadDate(new Date('2026-09-28T05:30:00Z'), now)).toBe(
      'il 28 settembre 2026 alle 07:30 (1 giorno e 6 ore fa)'
    );
  });

  it('omits the time after the first week', () => {
    expect(formatUploadDate(new Date('2026-09-12T07:00:00Z'), now)).toBe(
      'il 12 settembre 2026 (17 giorni fa)'
    );
  });

  it('returns nothing for missing or invalid dates', () => {
    expect(formatUploadDate(undefined, now)).toBeUndefined();
    expect(formatUploadDate(new Date(Number.NaN), now)).toBeUndefined();
  });
});

describe('formatAddedAt', () => {
  it('describes a movie added years ago', () => {
    expect(formatAddedAt(new Date('2018-01-16T10:00:00Z'), new Date('2026-09-29T12:00:00Z'))).toBe(
      'Aggiunto il 16 gennaio 2018 (8 anni fa)'
    );
  });

  it('includes the time for a recent movie', () => {
    expect(formatAddedAt(new Date('2026-09-29T10:00:00Z'), new Date('2026-09-29T12:00:00Z'))).toBe(
      'Aggiunto il 29 settembre 2026 alle 12:00 (2 ore fa)'
    );
  });

  it('omits a missing date', () => {
    expect(formatAddedAt(undefined)).toBeUndefined();
  });
});

it('pads episode codes without truncating large numbers', () => {
  expect(formatEpisodeCode(3, 4)).toBe('S03E04');
  expect(formatEpisodeCode(123, 104)).toBe('S123E104');
});

it('formats multiple libraries, special-only shows, and missing dates', () => {
  const text = formatAvailability({
    status: 'present',
    entries: [
      {
        libraryId: '1',
        libraryTitle: 'Anime',
        details: {
          kind: 'series',
          seasons: [],
          specials: 2,
          seasonProgress: [
            { season: 0, episodeCount: 2, episodes: [1, 2], latestEpisode: { episode: 2 } },
          ],
        },
      },
      {
        libraryId: '2',
        libraryTitle: 'Serie TV',
        details: {
          kind: 'series',
          seasons: [1],
          specials: 0,
          seasonProgress: [
            { season: 1, episodeCount: 21, episodes: range(21), latestEpisode: { episode: 21 } },
          ],
          latestEpisode: { season: 1, episode: 21 },
        },
      },
    ],
  });
  expect(text).toContain('Libreria: Anime');
  expect(text).toContain('soltanto speciali');
  expect(text).toContain('S01E21');
  expect(text).not.toContain('Aggiunto il');
});

it('formats selected season coverage without claiming completeness', () => {
  const result = {
    status: 'present' as const,
    entries: [
      {
        libraryId: '1',
        libraryTitle: 'Serie TV',
        details: {
          kind: 'series' as const,
          seasons: [3],
          specials: 0,
          seasonProgress: [
            { season: 3, episodeCount: 8, episodes: range(8), latestEpisode: { episode: 8 } },
          ],
          latestEpisode: { season: 3, episode: 8 },
        },
      },
      {
        libraryId: '2',
        libraryTitle: 'Anime',
        details: { kind: 'series' as const, seasons: [], specials: 0, seasonProgress: [] },
      },
    ],
  };
  expect(formatSeasonCoverage(result, 3)).toContain('S03E08');
  expect(formatSeasonCoverage(result, 3)).toContain('8 episodi numerati');
  expect(formatSeasonCoverage(result, 3)).toContain('S03 non è attualmente presente');
  expect(formatSeasonCoverage({ status: 'unknown', reason: 'network' }, 3)).toContain(
    'Non riesco a verificare'
  );
  expect(formatSeasonCoverage({ status: 'absent' }, 3)).toContain('serie non è attualmente');
});

it('formats partial season metadata and specials', () => {
  const result = {
    status: 'present' as const,
    entries: [
      {
        libraryId: '1',
        libraryTitle: 'Serie',
        details: {
          kind: 'series' as const,
          seasons: [],
          specials: 1,
          seasonProgress: [{ season: 0, episodeCount: 0, episodes: [] }],
        },
      },
    ],
  };
  expect(formatSeasonCoverage(result, 0)).toContain('S00 è presente');
  expect(formatSeasonCoverage(result, 0)).toContain('numerazione');
});

const show = (libraryId: string, seasons: number[], specials = 0) => ({
  libraryId,
  libraryTitle: `Libreria ${libraryId}`,
  details: { kind: 'series' as const, seasons, specials, seasonProgress: [] },
});

it('finds the latest regular season across libraries, ignoring specials', () => {
  expect(latestRegularSeason({ status: 'present', entries: [show('1', [1])] })).toBe(1);
  expect(
    latestRegularSeason({ status: 'present', entries: [show('1', [1, 2]), show('2', [3])] })
  ).toBe(3);
  expect(latestRegularSeason({ status: 'present', entries: [show('1', [0], 2)] })).toBeUndefined();
  expect(
    latestRegularSeason({
      status: 'present',
      entries: [{ libraryId: '1', libraryTitle: 'Film', details: { kind: 'movie' } }],
    })
  ).toBeUndefined();
  expect(latestRegularSeason({ status: 'absent' })).toBeUndefined();
  expect(latestRegularSeason({ status: 'unknown', reason: 'timeout' })).toBeUndefined();
});

describe('plexSince', () => {
  // A Roma è già il 27 dicembre.
  const now = new Date('2026-12-26T23:30:00Z');
  it.each([
    ['2026-12-26T23:05:00Z', 'da oggi'],
    ['2026-12-26T22:55:00Z', 'da ieri'],
    ['2026-12-15T12:00:00Z', 'da 12 giorni'],
    ['2026-11-27T12:00:00Z', 'da 30 giorni'],
    ['2026-11-26T12:00:00Z', 'da novembre 2026'],
    ['2024-02-29T23:30:00Z', 'da marzo 2024'],
    ['2026-12-28T12:00:00Z', undefined],
    ['1970-01-01T00:00:00Z', undefined],
    ['non valida', undefined],
  ])('%s: %s', (date, expected) => {
    expect(plexSince([new Date(date)], now)).toBe(expected);
  });

  it('counts whole days across the change of the clocks and uses the oldest valid date', () => {
    const dates = [new Date('2026-10-26T08:00:00Z'), undefined, new Date('2026-10-24T20:00:00Z')];
    expect(plexSince(dates, new Date('2026-10-26T09:00:00Z'))).toBe('da 2 giorni');
    expect(plexSince([])).toBeUndefined();
  });
});
