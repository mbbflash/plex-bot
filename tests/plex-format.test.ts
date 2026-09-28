import {
  formatAddedAt,
  formatAvailability,
  formatSeasonCoverage,
  latestRegularSeason,
} from '../src/domain/plex-format';
import { formatEpisodeCode } from '../src/domain/episode-code';

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

it('formats Italian absolute and relative dates in Europe/Rome', () => {
  expect(
    formatAddedAt(new Date('2024-12-21T23:30:00Z'), new Date('2024-12-23T00:00:00Z'))
  ).toContain('22 dicembre 2024');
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
