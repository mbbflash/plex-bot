import type { AvailabilityResult } from '../../src/domain/plex-availability';
import type { TitleDetails, TitleMatch } from '../../src/domain/title-catalog';

/** Plex finto: per ogni stagione, gli episodi presenti. */
export const onPlex = (seasons: Record<number, number[]>): AvailabilityResult => ({
  status: 'present',
  entries: [
    {
      libraryId: '1',
      libraryTitle: 'Serie',
      details: {
        kind: 'series',
        specials: 0,
        seasons: Object.keys(seasons).map(Number),
        seasonProgress: Object.entries(seasons).map(([season, episodes]) => ({
          season: Number(season),
          episodeCount: episodes.length,
          episodes,
        })),
      },
    },
  ],
});
export const filmOnPlex: AvailabilityResult = {
  status: 'present',
  entries: [{ libraryId: '1', libraryTitle: 'Film', details: { kind: 'movie' } }],
};

export const film = (title = 'Dune', imdb = 'tt1160419', year = 2021): TitleMatch => ({
  ref: { type: 'movie', imdb },
  title,
  year,
});
export const series: TitleDetails = {
  ref: { type: 'series', imdb: 'tt14452776', tmdb: 136315 },
  title: 'The Bear',
  year: 2022,
  seasons: [
    { season: 1, episodes: 8 },
    { season: 2, episodes: 10 },
    { season: 3, episodes: 10 },
    { season: 4, episodes: 10 },
  ],
};
export const upTo = (length: number) => Array.from({ length }, (_, index) => index + 1);
