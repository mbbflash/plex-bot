import type { InlineKeyboardButton } from 'grammy/types';
import type { RequestRecord } from '../../domain/request';
import { plexSince } from '../../domain/plex-format';
import { latestUpload } from '../../domain/series-overview';
import { seriesPlan, type SeriesPlan } from '../../domain/series-plan';
import { askButton, type AskDependencies, type Asker, type KnownTitle } from './card';
import { madeNow, unverified, waiting } from './film';
import { activeFollows } from './follow';
import { tellPresent } from './present-notice';
import {
  asksEpisodes,
  asksSeason,
  manySeasons,
  openRequests,
  PLEX_UNKNOWN,
  requestWhole,
  seasonsKind,
} from './requests';
import { bold } from './rich';
import { say, type Screen } from './screen';
import { ending, titleQuestion } from './screens';
import * as text from './texts';

export const readSeries = async (deps: AskDependencies, asker: Asker, known: KnownTitle) => {
  const [availability, details, open] = await Promise.all([
    deps.plex.find(known.ref.imdb, 'series', { title: known.title }),
    deps.titles.details(known.ref),
    openRequests(deps, asker.user.id, known.ref.imdb),
  ]);
  const plan = seriesPlan(availability, details?.seasons);
  const asked = (season: number) => open.some((row) => asksSeason(row, season));
  const awaited = (order: { season: number; episodes: number[] }) =>
    open.some((row) => asksEpisodes(row, asker.user.id, order));
  return { availability, details, open, plan, asked, awaited };
};
export type Reading = Awaited<ReturnType<typeof readSeries>>;

const onPlex = ({ present }: SeriesPlan): string =>
  `Su Plex ${present.length === 1 ? 'c’è' : 'ci sono'} ${text.seasons(present)}.`;

const seasonsAsked = (open: RequestRecord[]): string => {
  const many = open.map(manySeasons).find(Boolean);
  if (many) {
    return `le ${many}`;
  }
  const seasons = open.flatMap((row) => (row.season === undefined ? [] : [row.season]));
  return open.length > seasons.length ? '' : text.seasons(seasons.toSorted((a, b) => a - b));
};

/** `what` è già al singolare o al plurale, per esempio "le stagioni 4 e 5". */
export const requested = ({ ref, title }: KnownTitle, what: string, note = ''): Screen =>
  ending(
    '✅ Fatto!',
    [
      `Ho chiesto ${what} di `,
      bold(title),
      ` a Matteo. ${note}Quando ${/^(?:gli|le|i) /.test(what) ? 'arrivano' : 'arriva'} su Plex ti scrivo io.`,
    ],
    { imdb: ref.imdb }
  );

const complete = async (
  deps: AskDependencies,
  asker: Asker,
  { ref, title }: KnownTitle,
  { availability, details }: Reading
): Promise<Screen> => {
  const since = plexSince([latestUpload(availability)?.addedAt]);
  const followed = (await activeFollows(deps, asker.user.id)).some(({ imdb }) => imdb === ref.imdb);
  return ending(
    '✅ C’è già!',
    [
      bold(title),
      ` è su Plex con tutto quello che è uscito finora.${since ? ` L’ultimo episodio c’è ${since}.` : ''} ${text.enjoy}`,
      ...(followed ? ['\n\nTi scrivo io quando arrivano nuovi episodi.'] : []),
    ],
    {
      imdb: ref.imdb,
      closing: text.watchIt('series'),
      // L'unica chiusura con un secondo pulsante: serve solo se la serie continua.
      extra:
        details?.ongoing && !followed
          ? [[askButton('🔔 Avvisami dei nuovi episodi', 'follow', ref)]]
          : [],
    }
  );
};

/** Prima le stagioni che mancano; gli episodi solo se non manca una stagione intera. */
const missingQuestion = (
  known: KnownTitle,
  { plan, asked, awaited }: Reading
): Screen | undefined => {
  const { ref } = known;
  const absent = plan.absent.filter((season) => !asked(season));
  const no = [askButton('No, mi basta così', 'enough', ref)];
  const question = (missing: string, ask: string, yes: InlineKeyboardButton) => ({
    ...titleQuestion(known, `${onPlex(plan)} ${missing}`, ask, [[yes], no]),
    yesNo: true as const,
  });
  if (absent.length === 1) {
    const [season] = absent;
    return question(
      `Manca la ${season}.`,
      'La chiedo a Matteo?',
      askButton(`Sì, chiedi la stagione ${season}`, 'season', ref, season)
    );
  }
  if (absent.length) {
    return question(
      `Mancano ${text.seasons(absent)}.`,
      'Le chiedo a Matteo?',
      askButton('Sì, chiedile', 'missing', ref)
    );
  }
  if (plan.gap && !awaited(plan.gap)) {
    const { season, episodes } = plan.gap;
    const one = episodes.length === 1;
    return question(
      `Nella stagione ${season} ${one ? 'manca' : 'mancano'} ${text.episodes(episodes)}.`,
      one ? 'Lo chiedo a Matteo?' : 'Li chiedo a Matteo?',
      askButton(one ? 'Sì, chiedilo' : 'Sì, chiedili', 'season', ref, season)
    );
  }
  return undefined;
};

const requestAll = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  { availability, details }: Pick<Reading, 'availability' | 'details'>
): Promise<void> => {
  const unknown = availability.status === 'unknown';
  const count = details?.seasons?.length;
  await requestWhole(deps, asker, known, {
    kind: `Serie intera${count ? `, stagioni uscite finora ${count}` : ''}${unknown ? `. ${PLEX_UNKNOWN}` : ''}`,
  });
  await say(
    deps,
    asker,
    ending(
      '✅ Fatto!',
      [
        'Ho chiesto ',
        bold(known.title),
        ` a Matteo, tutta la serie. ${unknown ? unverified : ''}Quando arriva su Plex ti scrivo io.`,
      ],
      { imdb: known.ref.imdb }
    )
  );
};

export const confirmSeries = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const reading = await readSeries(deps, asker, known);
  const { plan, open } = reading;
  if (plan.status !== 'present') {
    await (open.length && !madeNow(open, asker)
      ? say(deps, asker, waiting(known, open, seasonsAsked(open)))
      : requestAll(deps, asker, known, reading));
    return;
  }
  const missing = plan.verified ? missingQuestion(known, reading) : undefined;
  if (missing) {
    await say(deps, asker, missing);
  } else if (!plan.verified) {
    const already = open.length ? ` Hai già chiesto ${seasonsAsked(open) || 'il resto'}.` : '';
    await say(deps, asker, {
      ...titleQuestion(
        known,
        `${onPlex(plan)}${already} Non so se è uscito altro.`,
        'Ti basta così?',
        [
          [askButton('Sì, mi basta', 'enough', known.ref)],
          [askButton('No, manca qualcosa', 'more', known.ref)],
        ]
      ),
      yesNo: true,
    });
  } else if (plan.absent.length || plan.gap) {
    await say(deps, asker, waiting(known, open, seasonsAsked(open)));
  } else {
    await say(deps, asker, await complete(deps, asker, known, reading));
    await tellPresent(deps, asker, known);
  }
};

export const askWholeSeries = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => requestAll(deps, asker, known, await readSeries(deps, asker, known));

/** Più stagioni in una volta sono una riga e un messaggio solo, come una serie intera. */
export const askMissing = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle
): Promise<void> => {
  const { plan, open, asked } = await readSeries(deps, asker, known);
  const absent = madeNow(open, asker)
    ? plan.absent
    : plan.absent.filter((season) => !asked(season));
  if (!absent.length) {
    await confirmSeries(deps, asker, known);
    return;
  }
  await requestWhole(deps, asker, known, { kind: seasonsKind(absent) });
  await say(deps, asker, requested(known, text.seasons(absent)));
};

export const enough = (deps: AskDependencies, asker: Asker, known: KnownTitle): Promise<void> =>
  say(
    deps,
    asker,
    ending('✅ Va bene!', [bold(known.title), ` ti aspetta su Plex. ${text.enjoy}`], {
      imdb: known.ref.imdb,
      closing: text.watchIt(known.ref.type),
    })
  );
