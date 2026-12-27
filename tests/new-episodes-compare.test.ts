import { findNews, type PlexSeasons, type SeriesProgress } from '../src/domain/new-episodes';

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

type Row = [
  name: string,
  plex: PlexSeasons,
  progress: SeriesProgress,
  latest: number | undefined,
  expected: string | undefined,
];

it.each<Row>([
  ['un buco in mezzo', { 1: 10, 2: 4 }, known(two), 5, undefined],
  ['niente, è tutto su Plex', { 1: 10, 2: 5 }, known(two), undefined, undefined],
  ['un episodio', { 1: 10, 2: 4 }, known(two), 4, 'stagione 2, episodio 5 · uscito il 22 dicembre'],
  [
    'più episodi',
    { 1: 9, 2: 2 },
    known(two),
    2,
    'stagione 2, episodi 3-5 · l’ultimo il 22 dicembre',
  ],
  ['il conteggio non basta', { 1: 10, 2: 4 }, known(two), undefined, 'read'],
  [
    'stagione in corso',
    { 1: 10 },
    known(two),
    undefined,
    'stagione 2, usciti 5 episodi · l’ultimo il 22 dicembre',
  ],
  [
    'stagione intera',
    { 1: 10 },
    known([
      [10, 10],
      [8, 8, '2025-06-08'],
    ]),
    undefined,
    'stagione 2, 8 episodi · uscita l’8 giugno 2025',
  ],
  [
    'fine di una stagione e altre due',
    { 1: 8 },
    known([
      [10, 10],
      [8, 8, '2025-09-01'],
      [1, 6, '2026-12-22'],
    ]),
    8,
    'stagione 1, episodi 9-10, e stagioni 2 e 3, 9 episodi · uscite da settembre 2025',
  ],
  [
    'stagione annunciata',
    { 1: 10 },
    known([
      [10, 10],
      [0, 8],
    ]),
    undefined,
    undefined,
  ],
  ['stagioni unite su Plex, complete', { 1: 15 }, known(two), undefined, undefined],
  [
    'stagioni unite su Plex, incomplete',
    { 1: 12 },
    known(two),
    undefined,
    'su Plex gli episodi sono numerati in un altro modo',
  ],
  [
    'stagione sconosciuta',
    { 9: 3 },
    known(two),
    undefined,
    'su Plex gli episodi sono numerati in un altro modo',
  ],
  [
    'numeri continui',
    { 1: 10, 2: 4 },
    known(two),
    14,
    'su Plex gli episodi sono numerati in un altro modo',
  ],
  [
    'finita da anni',
    { 1: 1 },
    known(two, { ended: true, last: '2025-12-26' }),
    undefined,
    undefined,
  ],
  [
    'finita da poco',
    { 1: 10 },
    known(two, { ended: true, last: '2025-12-27' }),
    undefined,
    'stagione 2, usciti 5 episodi · l’ultimo il 27 dicembre 2025',
  ],
])('%s', (_name, ...values) => {
  const [plex, progress, latest, expected] = values;
  const news = findNews(plex, progress, TODAY, latest);
  expect(typeof news === 'object' ? news.detail : news).toBe(expected);
});
