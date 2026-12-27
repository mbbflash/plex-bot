import { romeDate } from '../../domain/rome-date';
import type { ViewingSummary } from '../../domain/viewing-stats';
import { bold, type Piece } from '../ask/rich';
import { count, dayText, films, monthText, series, size } from './words';

const SHOWN_TITLES = 3;

const pausedLine = (item: ViewingSummary['tidy']['paused'][number]) =>
  `${item.title}, ${item.seen === 1 ? 'visto 1 episodio' : `visti ${item.seen} episodi`} su ${item.episodes}`;
const requestedLine = (item: ViewingSummary['tidy']['requested'][number]) =>
  `${item.title}, su Plex da ${monthText(item.addedAt)}`;

const section = (heading: [string, string], intro: string, lines: string[]): Piece[] => [
  `\n\n${heading[0]} `,
  bold(heading[1]),
  `\n${intro}`,
  ...lines.slice(0, SHOWN_TITLES).map((line) => `\n• ${line}`),
];

export const isTidy = ({ tidy }: ViewingSummary) =>
  !(
    tidy.unwatchedFilms.length ||
    tidy.unwatchedShows.length ||
    tidy.requested.length ||
    tidy.paused.length
  );

export const tidyText = (summary: ViewingSummary): Piece[] => {
  const { unwatchedFilms, unwatchedShows, requested, paused } = summary.tidy;
  const bytes = unwatchedFilms.reduce((sum, film) => sum + film.bytes, 0);
  return [
    '🧹 ',
    bold('Da sistemare'),
    ...(isTidy(summary) ? ['\n\nNiente da segnalare.'] : []),
    ...(unwatchedFilms.length
      ? section(
          ['📦', 'Mai visti da nessuno'],
          `${films(unwatchedFilms.length)} sul server da oltre 6 mesi, ${size(bytes)} in tutto\nI più pesanti`,
          unwatchedFilms.map((film) => `${film.title}, ${size(film.bytes)}`)
        )
      : []),
    ...(unwatchedShows.length
      ? section(
          ['📺', 'Serie mai iniziate'],
          `${series(unwatchedShows.length)} sul server da oltre 6 mesi`,
          unwatchedShows
        )
      : []),
    ...(requested.length
      ? section(
          ['🙋', 'Chiesti e mai guardati'],
          `${count(requested.length, 'titolo', 'titoli')} su Plex da oltre un mese`,
          requested.map(requestedLine)
        )
      : []),
    ...(paused.length
      ? section(
          ['⏸️', 'Serie lasciate a metà da tutti'],
          `${series(paused.length)} senza visioni da oltre 2 mesi`,
          paused.map(pausedLine)
        )
      : []),
    '\n\nIl bot non cancella nulla, decidi tu.',
  ];
};

const list = (heading: string, lines: string[]) =>
  [`${heading} (${lines.length})`, ...(lines.length ? lines : ['Nessuno']), ''].join('\r\n');

/** Gli elenchi interi, da aprire sul computer. Non contengono persone. */
export const tidyFile = ({ readAt, tidy }: ViewingSummary): string => {
  return [
    `Da sistemare su Plex, dati del ${dayText(readAt)} ${romeDate(readAt).year}\r\n`,
    list(
      'FILM MAI VISTI DA NESSUNO, dal più pesante',
      tidy.unwatchedFilms.map((film) => `${film.title}, ${size(film.bytes)}`)
    ),
    list('SERIE MAI INIZIATE', tidy.unwatchedShows),
    list('CHIESTI E MAI GUARDATI', tidy.requested.map(requestedLine)),
    list('SERIE LASCIATE A METÀ DA TUTTI', tidy.paused.map(pausedLine)),
  ].join('\r\n');
};
