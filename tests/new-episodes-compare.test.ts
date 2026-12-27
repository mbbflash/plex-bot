import { findNews, isOld, type PlexSeasons, type SeriesProgress } from '../src/domain/new-episodes';

const TODAY = '2026-12-27';
const known = (
  seasons: [released: number, planned: number, from?: string][],
  values: Partial<SeriesProgress> = {}
): SeriesProgress => ({
  ended: false,
  last: '2026-12-22',
  seasons: seasons.map(([released, planned, from], index) => ({
    season: index + 1,
    released,
    planned,
    from,
  })),
  ...values,
});
const two = [
  [10, 10],
  [5, 8],
] as [number, number][];

/** Una stagione intera su Plex, dal primo episodio. */
const upTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
const OTHER = 'su Plex gli episodi sono numerati in un altro modo';

type Row = [
  name: string,
  plex: PlexSeasons,
  progress: SeriesProgress,
  expected: string | undefined,
];

it.each<Row>([
  ['un buco in mezzo', { 1: upTo(10), 2: [1, 2, 3, 5] }, known(two), undefined],
  ['niente, è tutto su Plex', { 1: upTo(10), 2: upTo(5) }, known(two), undefined],
  ['TMDB è in ritardo', { 1: upTo(10), 2: upTo(6) }, known(two), undefined],
  [
    'un episodio',
    { 1: upTo(10), 2: upTo(4) },
    known(two),
    'stagione 2, episodio 5 · uscito il 22 dicembre',
  ],
  [
    'più episodi',
    { 1: upTo(9), 2: [2] },
    known(two),
    'stagione 2, episodi 3-5 · l’ultimo il 22 dicembre',
  ],
  [
    'stagione in corso',
    { 1: upTo(10) },
    known(two),
    'stagione 2, usciti 5 episodi · l’ultimo il 22 dicembre',
  ],
  [
    'stagione intera',
    { 1: upTo(10) },
    known([
      [10, 10],
      [8, 8, '2025-06-08'],
    ]),
    'stagione 2, 8 episodi · uscita l’8 giugno 2025',
  ],
  [
    'fine di una stagione e altre due',
    { 1: upTo(8) },
    known([
      [10, 10],
      [8, 8, '2025-09-01'],
      [1, 6, '2026-12-22'],
    ]),
    'stagione 1, episodi 9-10, e stagioni 2 e 3, 9 episodi · uscite da settembre 2025',
  ],
  [
    'stagione annunciata',
    { 1: upTo(10) },
    known([
      [10, 10],
      [0, 8],
    ]),
    undefined,
  ],
  ['stagioni unite su Plex, complete', { 1: upTo(15) }, known(two), undefined],
  ['stagioni unite su Plex, incomplete', { 1: upTo(12) }, known(two), OTHER],
  [
    'stagioni divise su Plex, complete',
    { 1: upTo(10), 2: upTo(3), 3: upTo(2) },
    known(two),
    undefined,
  ],
  ['stagione sconosciuta', { 9: upTo(3) }, known(two), OTHER],
  ['numeri continui', { 1: upTo(10), 2: [11, 12, 13, 14] }, known(two), OTHER],
])('%s', (_name, plex, progress, expected) => {
  expect(findNews(plex, progress, TODAY)?.detail).toBe(expected);
});

it('leaves out only what ended more than a year ago', () => {
  expect(isOld(known(two, { ended: true, last: '2025-12-26' }), TODAY)).toBe(true);
  expect(isOld(known(two, { ended: true, last: '2025-12-27' }), TODAY)).toBe(false);
  expect(isOld(known(two, { last: '2020-01-01' }), TODAY)).toBe(false);
});
