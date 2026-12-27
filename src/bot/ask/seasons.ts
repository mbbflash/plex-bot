import type { AvailabilityResult } from '../../domain/plex-availability';
import { seasonState } from '../../domain/series-overview';
import { plexSeasons, seasonNeed } from '../../domain/series-plan';
import type { ReleasedSeason } from '../../domain/title-catalog';
import { askButton, type AskDependencies, type Asker, type KnownTitle } from './card';
import { madeNow, waiting } from './film';
import { tellPresent } from './present-notice';
import { asksEpisodes, manySeasons, requestSeason } from './requests';
import { bold } from './rich';
import { change, homeRow, say, type Screen } from './screen';
import { ending, titleQuestion } from './screens';
import { readSeries, requested, type Reading } from './series';
import * as text from './texts';

const MAX_GUESSES = 2;
const MAX_GRID = 30;
const UNKNOWN_GRID = 8;
const LAST_SEASON = 100;

/** Il catalogo conosce la stagione, quindi si sa anche che è completa. */
const isReleased = ({ details }: Pick<Reading, 'details'>, season: number): boolean =>
  !!details?.seasons?.some((item) => item.season === season);

const seasonThere = (
  known: KnownTitle,
  { availability, details }: Reading,
  season: number
): Screen => {
  if (isReleased({ details }, season)) {
    return ending(
      '✅ C’è già!',
      [`La stagione ${season} di `, bold(known.title), ` è già su Plex. ${text.enjoy}`],
      { imdb: known.ref.imdb, closing: text.watchIt('series') }
    );
  }
  const state = seasonState(availability, season);
  const reach = state.kind === 'present' ? ` fino all’episodio ${state.latest}` : '';
  return {
    ...titleQuestion(
      known,
      `La stagione ${season} è già su Plex${reach}. Non so se ne sono usciti altri.`,
      'Li chiedo a Matteo?',
      [
        [askButton('Sì, chiedi i nuovi episodi', 'fresh', known.ref, season)],
        [askButton('No, mi basta così', 'enough', known.ref)],
      ]
    ),
    yesNo: true,
  };
};

/** Dice "ho chiesto" solo se la richiesta è salvata; ciò che la persona aspettava già resta com'è. */
const order = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  {
    reading: { availability, open },
    what,
    ...wanted
  }: { reading: Reading; what: string; season: number; episodes: number[] }
): Promise<void> => {
  // Chi sceglie una stagione pur avendo chiesto tutta la serie vuole proprio quella.
  const already = open.filter(
    (row) =>
      (row.season !== undefined || manySeasons(row)) && asksEpisodes(row, asker.user.id, wanted)
  );
  if (already.length && !madeNow(open, asker)) {
    await say(deps, asker, waiting(known, already, what));
    return;
  }
  await requestSeason(deps, asker, known, { ...wanted, availability });
  await say(deps, asker, requested(known, what));
};

export const askSeason = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  season: number
): Promise<void> => {
  const reading = await readSeries(deps, asker, known);
  const { availability, details } = reading;
  const need = seasonNeed(availability, season, details?.seasons);
  if (need.kind === 'present') {
    await say(deps, asker, seasonThere(known, reading, season));
    if (isReleased(reading, season)) {
      await tellPresent(deps, asker, known, season);
    }
    return;
  }
  const what =
    need.kind === 'missing'
      ? `${text.episodes(need.episodes)} della stagione ${season}`
      : `la stagione ${season}`;
  await order(deps, asker, known, { reading, what, season, episodes: need.episodes });
};

/** Chi chiede sa che è uscito altro e il bot no: gli episodi restano da precisare per Matteo. */
export const askNewEpisodes = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  season: number
): Promise<void> => {
  await order(deps, asker, known, {
    reading: await readSeries(deps, asker, known),
    what: `i nuovi episodi della stagione ${season}`,
    season,
    episodes: [],
  });
};

/** Le due cose più probabili; l'elenco delle stagioni compare solo se ce ne sono altre. */
export const showMore = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const { plan, asked, awaited } = await readSeries(deps, asker, known);
  const { ref } = known;
  const latest = plan.present.at(-1) ?? 0;
  const { gap } = plan;
  const guesses = [
    ...(gap && !awaited(gap)
      ? [
          askButton(
            text.capital(`${text.episodes(gap.episodes)}, stagione ${gap.season}`),
            'season',
            ref,
            gap.season
          ),
        ]
      : []),
    ...plan.absent
      .filter((season) => !asked(season))
      .map((season) => askButton(`La stagione ${season}`, 'season', ref, season)),
    ...(asked(latest + 1)
      ? []
      : [askButton(`La stagione ${latest + 1}`, 'season', ref, latest + 1)]),
    ...(!latest || gap?.season === latest || awaited({ season: latest, episodes: [] })
      ? []
      : [askButton(`Episodi della stagione ${latest}`, 'fresh', ref, latest)]),
  ];
  const best = guesses.slice(0, MAX_GUESSES).map((button) => [button]);
  await say(
    deps,
    asker,
    titleQuestion(known, '', 'Che cosa manca?', [
      ...best,
      ...(guesses.length === MAX_GUESSES ? [] : [[askButton('Un’altra stagione', 'grid', ref)]]),
      homeRow(),
    ])
  );
};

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
  const { availability, details } = await readSeries(deps, asker, known);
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
  const screen = titleQuestion(known, '', 'Quale stagione ti serve?', [
    ...rows,
    ...(details?.seasons?.length || after > LAST_SEASON
      ? []
      : [[askButton('Altre stagioni', 'grid', known.ref, after)]]),
    homeRow(),
  ]);
  await (from ? change : say)(deps, asker, screen);
};
