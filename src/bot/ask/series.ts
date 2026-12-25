import type { InlineKeyboardButton } from 'grammy/types';
import type { AvailabilityResult } from '../../domain/plex-availability';
import type { RequestRecord } from '../../domain/request';
import { plexSeasons, seasonNeed, seriesPlan, type SeriesPlan } from '../../domain/series-plan';
import type { ReleasedSeason } from '../../domain/title-catalog';
import {
  askButton,
  kindLine,
  showCard,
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

const seriesCard = (known: KnownTitle, line: string, keyboard: Card['keyboard']): Card => ({
  title: known.title,
  body: `${kindLine('series', known.year)} ${line}`,
  keyboard,
});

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

const describe = (plan: SeriesPlan, released?: ReleasedSeason[]): string => {
  if (plan.status === 'unknown') {
    return text.plexUnknown;
  }
  if (plan.status === 'absent') {
    return text.releasedLine(released);
  }
  const missing = missingLines(plan);
  if (!missing.length && plan.verified) {
    return 'Su Plex c’è tutto quello che è uscito finora.';
  }
  const there = `Su Plex ${plan.present.length === 1 ? 'c’è' : 'ci sono'} ${text.seasons(plan.present)}.`;
  return [there, ...(missing.length ? missing : ['Non so se è uscito altro.'])].join('\n');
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
  return plan.verified && !plan.absent.length && !plan.gap
    ? [[askButton('Avvisami dei nuovi episodi', 'follow', ref, latest)]]
    : [];
};

const openLine = (open: RequestRecord[]): string => {
  const seasons = open.flatMap((row) => (row.season === undefined ? [] : [row.season]));
  return open.length > seasons.length
    ? `Hai già chiesto tutta la serie. ${text.promise}`
    : `Hai già chiesto ${text.seasons(seasons.toSorted((a, b) => a - b))}. ${text.promise}`;
};

const undoButton = (known: KnownTitle, season?: number) =>
  askButton('Annulla la richiesta', 'undo', known.ref, season);

export const showSeries = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  poster?: string
): Promise<void> => {
  const [{ availability, details }, open] = await Promise.all([
    readSeries(deps, known),
    openRequests(deps, asker.user.id, known.ref.imdb),
  ]);
  const plan = seriesPlan(availability, details?.seasons);
  const single = open.length === 1 ? open[0] : undefined;
  await showCard(deps, asker, {
    ...seriesCard(
      known,
      [describe(plan, details?.seasons), ...(open.length ? [openLine(open)] : [])].join('\n'),
      [
        ...suggestions(known, plan, open),
        ...(single ? [[undoButton(known, single.season)]] : []),
        ...(open.length > 1 ? [[askButton(text.MY_REQUESTS, 'requests')]] : []),
        ...(plan.status === 'present' ? [[askButton('Mi serve altro', 'more', known.ref)]] : []),
        [askButton('Non è questa', 'other', known.ref)],
      ]
    ),
    poster: poster ?? details?.poster,
  });
};

const done = (known: KnownTitle, what: string, season?: number): Card =>
  seriesCard(known, `Fatto, ho chiesto ${what} a Matteo. ${text.promise}`, [
    [undoButton(known, season)],
    [askButton('Mi serve altro', 'more', known.ref)],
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
    await showCard(
      deps,
      asker,
      seriesCard(known, `La stagione ${season} è già su Plex. Buona visione!`, [
        [askButton('Avvisami dei nuovi episodi', 'follow', known.ref, season)],
        [askButton('Ha un problema', 'problem', known.ref, season)],
        [askButton('Indietro', 'grid', known.ref)],
      ])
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

export const showMore = (deps: AskDependencies, asker: Asker, known: KnownTitle): Promise<void> =>
  showCard(
    deps,
    asker,
    seriesCard(known, 'Che cosa ti serve?', [
      [askButton('Un’altra stagione', 'grid', known.ref)],
      [askButton('Avvisami dei nuovi episodi', 'follow', known.ref)],
      [askButton('C’è un problema', 'problem', known.ref)],
      [askButton('Indietro', 'view', known.ref)],
    ])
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
  known: KnownTitle
): Promise<void> => {
  const { availability, details } = await readSeries(deps, known);
  const buttons = gridSeasons(availability, details?.seasons).map((season) =>
    askButton(`Stagione ${season}`, 'season', known.ref, season)
  );
  const rows = Array.from({ length: Math.ceil(buttons.length / 2) }, (_, index) =>
    buttons.slice(index * 2, index * 2 + 2)
  );
  await showCard(
    deps,
    asker,
    seriesCard(known, 'Quale stagione ti serve?', [
      ...rows,
      [askButton('Indietro', 'view', known.ref)],
    ])
  );
};
