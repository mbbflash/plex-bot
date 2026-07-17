import { formatAddedAt, formatAvailability, formatEpisodeCode } from '../src/domain/plex-format';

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
        details: { kind: 'series', seasons: [], specials: 2 },
      },
      {
        libraryId: '2',
        libraryTitle: 'Serie TV',
        details: {
          kind: 'series',
          seasons: [1],
          specials: 0,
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
