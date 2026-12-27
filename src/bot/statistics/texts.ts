import type { InlineKeyboardMarkup } from 'grammy/types';
import { romeDate } from '../../domain/rome-date';
import {
  DAY_MS,
  periodDays,
  type Period,
  type PeriodStats,
  type ViewingSummary,
} from '../../domain/viewing-stats';
import type { PlexLoad } from '../../infrastructure/sql-viewing';
import { bold, type Piece } from '../ask/rich';
import { isTidy, tidyText } from './tidy';
import { count, dayText, episodes, films, monthText, people } from './words';

/** h riepilogo, t titoli, p persone, a tutte le persone, d da sistemare, f elenchi completi. */
export type StatisticsView = 'h' | 't' | 'p' | 'a' | 'd' | 'f';

const periodNames: Record<Period, string> = {
  w: 'ultimi 7 giorni',
  m: 'ultimi 30 giorni',
  y: 'ultimi 12 mesi',
};
const periodButtons: Record<Period, string> = { w: 'Settimana', m: 'Mese', y: 'Anno' };
const before: Partial<Record<Period, string>> = {
  w: 'Nei 7 giorni prima',
  m: 'Nei 30 giorni prima',
};
const weekdays = [
  'la domenica',
  'il lunedì',
  'il martedì',
  'il mercoledì',
  'il giovedì',
  'il venerdì',
  'il sabato',
];
const SHOWN = 5;
/** Telegram accetta 4096 caratteri; il resto serve al titolo e alle note. */
const LIST_LIMIT = 3_600;

const hours = (minutes: number) => {
  const value = Math.round(minutes / 60);
  return minutes > 0 && value === 0 ? 'meno di un’ora' : `circa ${count(value, 'ora', 'ore')}`;
};
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const button = (text: string, view: StatisticsView, period: Period) => ({
  text,
  callback_data: `st:${view}:${period}`,
});
const periodRow = (view: StatisticsView, current: Period) =>
  (Object.keys(periodDays) as Period[]).map((period) =>
    button(`${period === current ? '✓ ' : ''}${periodButtons[period]}`, view, period)
  );

const habitsText = ({ habits }: PeriodStats): Piece[] =>
  habits
    ? [
        '\n\n🕘 Si guarda di più ',
        bold(`${weekdays[habits.weekday]}, tra le ${habits.hour} e le ${(habits.hour + 2) % 24}`),
      ]
    : [];

const winners = ({ topFilms: [film], topShows: [show] }: PeriodStats): Piece[] =>
  film || show
    ? [
        '\n\n🏆 ',
        bold('I più visti'),
        ...(film ? [`\nFilm; ${film.title}, ${people(film.people)}`] : []),
        ...(show ? [`\nSerie; ${show.title}, ${people(show.people)}`] : []),
      ]
    : [];

export interface Live {
  watching?: number;
  load?: PlexLoad;
}

const computer = ({ watching, load }: Live, start: number): Piece[] => {
  const lines = [
    ...(watching === undefined
      ? []
      : [watching ? `Adesso guardano in ${watching}` : 'Adesso non guarda nessuno']),
    ...(load
      ? [
          `Al massimo hanno guardato in ${load.peak} insieme`,
          `Ha convertito il video per il ${Math.round(load.converting * 100)}% del tempo`,
        ]
      : []),
    // Queste due non stanno nella cronologia di Plex: partono da quando il bot le conta.
    ...(load && Date.parse(load.from) > start
      ? [`Contato dal ${dayText(Date.parse(load.from))}`]
      : []),
  ];
  return lines.length ? ['\n\n💻 ', bold('Il PC'), ...lines.map((line) => `\n${line}`)] : [];
};

const homeText = (summary: ViewingSummary, period: Period, live: Live): Piece[] => {
  const stats = summary.periods[period];
  const { hour } = romeDate(summary.readAt);
  return [
    '📊 ',
    bold(`Plex, ${periodNames[period]}`),
    '\n\n',
    ...(stats.people.length
      ? [
          bold(capital(hours(stats.minutes))),
          ` di visione\n${films(stats.films)} e ${episodes(stats.episodes)} finiti`,
        ]
      : ['Nessuno ha finito di guardare qualcosa.']),
    ...(stats.before ? [`\n${before[period]} ${hours(stats.before)}`] : []),
    ...(stats.people.length
      ? ['\n\n👥 Hanno guardato qualcosa ', bold(people(stats.people.length))]
      : []),
    ...winners(stats),
    ...habitsText(stats),
    ...computer(live, summary.readAt - periodDays[period] * DAY_MS),
    '\n\nLe ore sono una stima; contano i titoli finiti, non quelli lasciati a metà.',
    ...(period === 'y' && summary.countedSince
      ? [` Le visioni sono tante, quindi conto solo dal ${dayText(summary.countedSince)}.`]
      : []),
    ` Plex letto il ${dayText(summary.readAt)} alle ${hour}.`,
  ];
};

const titlesText = ({ topFilms, topShows }: PeriodStats, period: Period): Piece[] => [
  '🏆 ',
  bold(`I più visti, ${periodNames[period]}`),
  ...(topFilms.length || topShows.length
    ? ['\nIn ordine di quante persone li hanno visti']
    : ['\n\nAncora niente.']),
  ...(topFilms.length ? ['\n\n🎬 ', bold('FILM')] : []),
  ...topFilms.map((item, index) => `\n${index + 1}. ${item.title}, ${people(item.people)}`),
  ...(topShows.length ? ['\n\n📺 ', bold('SERIE')] : []),
  ...topShows.map(
    (item, index) =>
      `\n${index + 1}. ${item.title}, ${people(item.people)}, ${episodes(item.episodes)}`
  ),
];

/** Un elenco lungo si ferma prima del limite di Telegram e dice quanto manca. */
const fitted = (lines: string[]): string => {
  let text = '';
  for (const [index, line] of lines.entries()) {
    if (text.length + line.length > LIST_LIMIT) {
      return `${text}\ne altri ${lines.length - index}`;
    }
    text += `\n${line}`;
  }
  return text;
};

/** «Ad agosto», ma «a giugno». */
const inMonth = (time: number) => {
  const month = monthText(time);
  return `${month.startsWith('a') ? 'ad' : 'a'} ${month}`;
};

const idleText = ({ idle }: ViewingSummary): Piece[] => {
  const recent = idle.flatMap(({ name, last }) => (last ? [{ name, last }] : []));
  // Plex ricorda anche chi non ha più accesso: elencarli tutti nasconderebbe chi si è fermato ora.
  const silent = idle.length - recent.length;
  return [
    ...(recent.length ? ['\n\n😴 ', bold('Fermi da più di 3 mesi')] : []),
    ...recent.slice(0, SHOWN).map(({ name, last }) => `\n${name}, ultima volta ${inMonth(last)}`),
    ...(recent.length > SHOWN ? [`\ne altri ${recent.length - SHOWN}`] : []),
    ...(silent
      ? [
          `\n\n${count(silent, 'account non guarda', 'account non guardano')} niente da un anno. Plex può contare anche chi non ha più accesso.`,
        ]
      : []),
  ];
};

const finished = (person: PeriodStats['people'][number]) =>
  [
    ...(person.films ? [films(person.films)] : []),
    ...(person.episodes ? [episodes(person.episodes)] : []),
  ].join(', ');

const peopleText = (summary: ViewingSummary, period: Period): Piece[] => {
  const list = summary.periods[period].people;
  const rest = list.slice(SHOWN);
  const minutes = rest.reduce((sum, person) => sum + person.minutes, 0);
  return [
    '👥 ',
    bold(`Chi guarda di più, ${periodNames[period]}`),
    '\n',
    ...(list.length ? [] : ['\nNessuno ha finito di guardare qualcosa.']),
    ...list
      .slice(0, SHOWN)
      .flatMap((person, index): Piece[] => [
        `\n${index + 1}. `,
        bold(person.name),
        `, ${hours(person.minutes)}\n    ${finished(person)}`,
      ]),
    ...(rest.length
      ? [
          `\n\n${rest.length === 1 ? 'Un’altra persona' : `Altre ${rest.length} persone`}, ${hours(minutes)} in tutto`,
        ]
      : []),
    ...idleText(summary),
  ];
};

const everyoneText = (summary: ViewingSummary, period: Period): Piece[] => [
  '👥 ',
  bold(`Tutte le persone, ${periodNames[period]}`),
  '\n',
  fitted(
    summary.periods[period].people.map(
      ({ name, minutes }, index) => `${index + 1}. ${name}, ${hours(minutes)}`
    )
  ),
];

export interface Screen {
  pieces: Piece[];
  keyboard: InlineKeyboardMarkup;
}

const screen = (
  pieces: Piece[],
  inline_keyboard: InlineKeyboardMarkup['inline_keyboard']
): Screen => ({ pieces, keyboard: { inline_keyboard } });

export const statisticsScreen = (
  summary: ViewingSummary,
  view: Exclude<StatisticsView, 'f'>,
  period: Period,
  live: Live = {}
): Screen => {
  const back = [button('⬅️ Indietro', 'h', period)];
  if (view === 't') {
    return screen(titlesText(summary.periods[period], period), [periodRow(view, period), back]);
  }
  if (view === 'p') {
    const all = summary.periods[period].people.length > SHOWN;
    return screen(peopleText(summary, period), [
      periodRow(view, period),
      ...(all ? [[button('Mostra tutti', 'a', period)]] : []),
      back,
    ]);
  }
  if (view === 'a') {
    return screen(everyoneText(summary, period), [
      periodRow(view, period),
      [button('⬅️ Indietro', 'p', period)],
    ]);
  }
  if (view === 'd') {
    return screen(tidyText(summary), [
      ...(isTidy(summary) ? [] : [[button('📄 Mandami gli elenchi completi', 'f', period)]]),
      back,
    ]);
  }
  return screen(homeText(summary, period, live), [
    periodRow(view, period),
    [button('🏆 Titoli', 't', period), button('👥 Persone', 'p', period)],
    [button('🧹 Da sistemare', 'd', period)],
  ]);
};
