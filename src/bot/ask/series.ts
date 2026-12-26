import type { InlineKeyboardButton } from 'grammy/types';
import type { AvailabilityResult } from '../../domain/plex-availability';
import type { RequestRecord } from '../../domain/request';
import { plexSince } from '../../domain/plex-format';
import { latestUpload, seasonState } from '../../domain/series-overview';
import { plexSeasons, seasonNeed, seriesPlan, type SeriesPlan } from '../../domain/series-plan';
import type { ReleasedSeason } from '../../domain/title-catalog';
import {
  askButton,
  backButton,
  imdbButton,
  showCard,
  titleCard,
  type AskDependencies,
  type Asker,
  type Card,
  type KnownTitle,
} from './card';
import { openRequests, requestSeason, requestWhole } from './requests';
import * as text from './texts';

const MAX_SEASON_BUTTONS = 3;
const MAX_GRID = 30;
const UNKNOWN_GRID = 8;
const LAST_SEASON = 100;

const readSeries = async (deps: AskDependencies, known: KnownTitle) => {
  const [availability, details] = await Promise.all([
    deps.plex.find(known.ref.imdb, 'series', { title: known.title }),
    deps.titles.details(known.ref),
  ]);
  return { availability, details };
};

const missingLines = (plan: SeriesPlan): string[] => {
  const latest = plan.present.at(-1) ?? 0;
  const { absent, gap } = plan;
  return [
    ...(absent.length === 1
      ? [`La stagione ${absent[0]} ${absent[0] > latest ? 'è uscita e ' : ''}manca.`]
      : absent.length
        ? [`Mancano ${text.seasons(absent)}.`]
        : []),
    ...(gap
      ? [
          `Nella stagione ${gap.season} ${gap.episodes.length === 1 ? 'manca' : 'mancano'} ${text.episodes(gap.episodes)}.`,
        ]
      : []),
  ];
};

const describe = (
  plan: SeriesPlan,
  availability: AvailabilityResult,
  released?: ReleasedSeason[]
): string => {
  if (plan.status === 'unknown') {
    return text.plexUnknown;
  }
  if (plan.status === 'absent') {
    return text.releasedLine(released);
  }
  const missing = missingLines(plan);
  if (!missing.length && plan.verified) {
    // Se manca qualcosa la data non si dice: farebbe pensare che la serie sia completa.
    const since = plexSince([latestUpload(availability)?.addedAt]);
    return `✅ Su Plex c’è tutto quello che è uscito finora.${since ? ` L’ultimo episodio c’è ${since}.` : ''}`;
  }
  const there = `📺 Su Plex ${plan.present.length === 1 ? 'c’è' : 'ci sono'} ${text.seasons(plan.present)}.`;
  return [there, ...missing, ...(plan.verified ? [] : ['Non so se è uscito altro.'])].join('\n');
};

/**
 * Senza catalogo il bot non sa che cosa è uscito, quindi lo lascia dire a chi chiede: altri episodi
 * dell'ultima stagione, la stagione dopo e, se c'è, una stagione saltata.
 */
const guesses = (
  { ref }: KnownTitle,
  { present, absent, gap }: SeriesPlan,
  asked: (season: number) => boolean
): InlineKeyboardButton[][] => {
  const latest = present.at(-1)!;
  const season = (number: number) =>
    askButton(`Chiedi la stagione ${number}`, 'season', ref, number);
  const skipped = absent.findLast((number) => !asked(number));
  return [
    ...(gap && !asked(gap.season)
      ? [[askButton('Chiedi gli episodi che mancano', 'season', ref, gap.season)]]
      : []),
    ...(gap?.season === latest || asked(latest)
      ? []
      : [[askButton(`Nuovi episodi della stagione ${latest}`, 'fresh', ref, latest)]]),
    ...(asked(latest + 1) ? [] : [[season(latest + 1)]]),
    ...(skipped === undefined ? [] : [[season(skipped)]]),
  ];
};

/** Prima ciò che manca davvero; una stagione già chiesta non viene riproposta. */
const suggestions = (
  known: KnownTitle,
  plan: SeriesPlan,
  open: RequestRecord[]
): InlineKeyboardButton[][] => {
  const { ref } = known;
  const whole = open.some((row) => row.season === undefined);
  const asked = (season: number) => whole || open.some((row) => row.season === season);
  if (plan.status !== 'present') {
    return [
      ...(open.length ? [] : [[askButton('Chiedi tutta la serie', 'ask', ref)]]),
      ...(whole || (plan.status === 'absent' && plan.absent.length === 1)
        ? []
        : [[askButton('Solo una stagione', 'grid', ref)]]),
    ];
  }
  if (!plan.verified) {
    return guesses(known, plan, asked);
  }
  const wanted = plan.absent.filter((season) => !asked(season));
  const latest = plan.present.at(-1)!;
  const nearest = [
    ...wanted.filter((season) => season > latest),
    ...wanted.filter((season) => season < latest),
  ].slice(0, MAX_SEASON_BUTTONS);
  if (nearest.length) {
    return nearest.map((season) => [
      askButton(`Chiedi la stagione ${season}`, 'season', ref, season),
    ]);
  }
  if (plan.gap && !asked(plan.gap.season)) {
    return [[askButton('Chiedi gli episodi che mancano', 'season', ref, plan.gap.season)]];
  }
  return !plan.absent.length && !plan.gap
    ? [[askButton('Avvisami dei nuovi episodi', 'follow', ref, latest)]]
    : [];
};

const openLine = (open: RequestRecord[]): string => {
  const seasons = open.flatMap((row) => (row.season === undefined ? [] : [row.season]));
  return open.length > seasons.length
    ? `⏳ Hai già chiesto tutta la serie. ${text.promise}`
    : `⏳ Hai già chiesto ${text.seasons(seasons.toSorted((a, b) => a - b))}. ${text.promise}`;
};

const undoButton = (known: KnownTitle, season?: number) =>
  askButton('Annulla la richiesta', 'undo', known.ref, season);

export const showSeries = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const [{ availability, details }, open] = await Promise.all([
    readSeries(deps, known),
    openRequests(deps, asker.user.id, known.ref.imdb),
  ]);
  const plan = seriesPlan(availability, details?.seasons);
  const single = open.length === 1 ? open[0] : undefined;
  await showCard(
    deps,
    asker,
    titleCard(
      known,
      [
        describe(plan, availability, details?.seasons),
        ...(open.length ? [openLine(open)] : []),
      ].join('\n'),
      [
        ...suggestions(known, plan, open),
        ...(single ? [[undoButton(known, single.season)]] : []),
        ...(open.length > 1 ? [[askButton(text.MY_REQUESTS, 'requests')]] : []),
        [
          ...(plan.status === 'present' ? [askButton('Mi serve altro', 'more', known.ref)] : []),
          imdbButton(known),
        ],
      ],
      askButton('Non è questa', 'other', known.ref)
    )
  );
};

const done = (known: KnownTitle, what: string, season?: number): Card =>
  titleCard(known, `👍 Fatto, ho chiesto ${what} a Matteo. ${text.promise}`, [
    [undoButton(known, season)],
    [askButton('Mi serve altro', 'more', known.ref), imdbButton(known)],
  ]);

export const askWholeSeries = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const count = (await deps.titles.details(known.ref))?.seasons?.length;
  await requestWhole(deps, asker, known, {
    kind: `Serie intera${count ? `, stagioni uscite finora ${count}` : ''}`,
  });
  await showCard(deps, asker, done(known, 'tutta la serie'));
};

const complete = (season: number): string =>
  `✅ La stagione ${season} è già su Plex. ${text.enjoy}`;

const upToNow = (availability: AvailabilityResult, season: number): string => {
  const state = seasonState(availability, season);
  const reach = state.kind === 'present' ? ` fino all’episodio ${state.latest}` : '';
  return `✅ La stagione ${season} è già su Plex${reach}. Se ne sono usciti altri, puoi chiederli.`;
};

export const askSeason = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  season: number
): Promise<void> => {
  const [{ availability, details }, open] = await Promise.all([
    readSeries(deps, known),
    openRequests(deps, asker.user.id, known.ref.imdb),
  ]);
  const need = seasonNeed(availability, season, details?.seasons);
  if (need.kind === 'present') {
    const verified = details?.seasons?.some((item) => item.season === season);
    await showCard(
      deps,
      asker,
      titleCard(
        known,
        verified ? complete(season) : upToNow(availability, season),
        [
          ...(verified ? [] : [[askButton('Chiedi i nuovi episodi', 'fresh', known.ref, season)]]),
          [askButton('Avvisami dei nuovi episodi', 'follow', known.ref, season)],
          [askButton('Ha un problema', 'problem', known.ref, season)],
        ],
        backButton('grid', known.ref)
      )
    );
    return;
  }
  if (!open.some((row) => row.season === season)) {
    await requestSeason(deps, asker, known, { season, episodes: need.episodes, availability });
  }
  const what =
    need.kind === 'missing'
      ? `${text.episodes(need.episodes)} della stagione ${season}`
      : `la stagione ${season}`;
  await showCard(deps, asker, done(known, what, season));
};

/** Chi chiede sa che è uscito altro e il bot no: gli episodi restano da precisare per Matteo. */
export const askNewEpisodes = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  season: number
): Promise<void> => {
  const [availability, open] = await Promise.all([
    deps.plex.find(known.ref.imdb, 'series', { title: known.title }),
    openRequests(deps, asker.user.id, known.ref.imdb),
  ]);
  if (!open.some((row) => row.season === season)) {
    await requestSeason(deps, asker, known, { season, episodes: [], availability });
  }
  await showCard(deps, asker, done(known, `i nuovi episodi della stagione ${season}`, season));
};

export const showMore = (deps: AskDependencies, asker: Asker, known: KnownTitle): Promise<void> =>
  showCard(
    deps,
    asker,
    titleCard(
      known,
      'Che cosa ti serve?',
      [
        [askButton('Un’altra stagione', 'grid', known.ref)],
        [askButton('Avvisami dei nuovi episodi', 'follow', known.ref)],
        [askButton('C’è un problema', 'problem', known.ref)],
      ],
      backButton('view', known.ref)
    )
  );

/** Le stagioni uscite o, se il catalogo non le conosce, quelle di Plex più qualcuna. */
const gridSeasons = (availability: AvailabilityResult, released?: ReleasedSeason[]): number[] => {
  const present = plexSeasons(availability);
  const known = [...new Set([...present, ...(released ?? []).map((item) => item.season)])];
  const length = released?.length ? 0 : Math.max(UNKNOWN_GRID, (present.at(-1) ?? 0) + 1);
  return [...new Set([...known, ...Array.from({ length }, (_, index) => index + 1)])]
    .toSorted((a, b) => a - b)
    .slice(-MAX_GRID);
};

export const showSeasons = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  from?: number
): Promise<void> => {
  const { availability, details } = await readSeries(deps, known);
  const seasons = from
    ? Array.from({ length: UNKNOWN_GRID }, (_, index) => from + index)
    : gridSeasons(availability, details?.seasons);
  const after = seasons.at(-1)! + 1;
  const buttons = seasons.map((season) =>
    askButton(`Stagione ${season}`, 'season', known.ref, season)
  );
  const rows = Array.from({ length: Math.ceil(buttons.length / 2) }, (_, index) =>
    buttons.slice(index * 2, index * 2 + 2)
  );
  await showCard(
    deps,
    asker,
    titleCard(
      known,
      'Quale stagione ti serve?',
      [
        ...rows,
        ...(details?.seasons?.length || after > LAST_SEASON
          ? []
          : [[askButton('Altre stagioni', 'grid', known.ref, after)]]),
      ],
      backButton(from ? 'grid' : 'view', known.ref)
    )
  );
};
