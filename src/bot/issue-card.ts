import { MAX_NOTE, type ContentIssue, type IssueReason } from '../domain/tv-state';
import { singleLine } from '../domain/user-text';
import { rich, type Piece } from './ask/rich';
import { episodeNumbers, linkedTitle, type AdminCard } from './request-log-view';
import { smallPreview } from './telegram-messages';

/** Lo stesso problema detto come scelta, a chi lo segnala e nella scheda già chiusa. */
export const issueReasons: Record<IssueReason, { label: string; told: string; was: string }> = {
  audio: { label: 'Non è in italiano', told: 'non è in italiano', was: 'non era in italiano' },
  subtitles: {
    label: 'Mancano i sottotitoli',
    told: 'non ha i sottotitoli',
    was: 'mancavano i sottotitoli',
  },
  file: {
    label: 'Non parte o si blocca',
    told: 'non parte o si blocca',
    was: 'non partiva o si bloccava',
  },
  quality: { label: 'Si vede male', told: 'si vede male', was: 'si vedeva male' },
  other: { label: 'Altro', told: 'ha un problema', was: 'aveva un altro problema' },
};

const MAX_NOTE_LINES = 3_000;

/**
 * Le parole di chi segnala stanno tra virgolette, una nota per riga, e non possono sembrare altre
 * righe della scheda. Se sono troppe per un messaggio di Telegram restano le più recenti.
 */
const noteLines = ({ note }: ContentIssue): string => {
  const lines = note
    .split('\n')
    .map((line) => singleLine(line, MAX_NOTE).replace(/[“”]/g, '"'))
    .filter(Boolean)
    .map((line) => `“${line}”\n`);
  while (lines.join('').length > MAX_NOTE_LINES) {
    lines.shift();
  }
  return lines.join('');
};

/** Un film non ha stagione; di una serie può mancare, se chi segnala non l'ha detta. */
const scope = ({ movie, season, episodes, title }: ContentIssue): string => {
  if (movie || (!season && title)) {
    return '';
  }
  return ` · ${season ? `stagione ${season}` : 'speciali'}${episodes.length ? ` · ${episodeNumbers(episodes)}` : ''}`;
};

export const isIssueClosed = ({ status }: ContentIssue): boolean =>
  status === 'resolved' || status === 'denied';

/** La scheda di una segnalazione. `ending` prende il posto dello stato, per una domanda. */
export const issueCard = (issue: ContentIssue, ending?: Piece[]): AdminCard => {
  const header = [linkedTitle(issue.imdb, issue.title), scope(issue)];
  const link_preview_options = smallPreview(issue.title ? undefined : issue.imdb);
  const reason = issueReasons[issue.reason];
  if (isIssueClosed(issue)) {
    const fixed = issue.status === 'resolved';
    return {
      ...rich([
        fixed ? '✅ ' : '❌ ',
        ...header,
        fixed ? `\nSistemato · ${reason.was}` : `\nNon si può sistemare · ${reason.told}`,
      ]),
      link_preview_options,
    };
  }
  const people = issue.users.length;
  return {
    ...rich([
      '🔧 ',
      ...header,
      '\n',
      { text: reason.label, bold: true },
      `\n${noteLines(issue)}\nSegnalato da ${people === 1 ? 'una persona' : `${people} persone`}\n`,
      ...(ending
        ? ['\n', ...ending]
        : [issue.status === 'paused' ? '⏸️ Ci vuole tempo' : '📨 Da sistemare']),
    ]),
    link_preview_options,
  };
};
