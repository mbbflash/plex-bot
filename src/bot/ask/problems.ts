import { randomUUID } from 'node:crypto';
import type { Message } from 'grammy/types';
import { MAX_NOTE, type ContentIssue, type IssueReason } from '../../domain/tv-state';
import { singleLine } from '../../domain/user-text';
import { saveTvState, tvStates } from '../tv-common';
import { deliverTvIssue } from '../tv-issues';
import { assertCanReport } from '../user-limits';
import { askButton, type AskDependencies, type Asker, type KnownTitle } from './card';
import { bold } from './rich';
import { answeredQuestion, homeRow, prompt, say, type Screen } from './screen';
import { ending, titleQuestion } from './screens';

const reasons: Record<IssueReason, { label: string; told: string }> = {
  audio: { label: 'Non è in italiano', told: 'non è in italiano' },
  subtitles: { label: 'Mancano i sottotitoli', told: 'non ha i sottotitoli' },
  file: { label: 'Non parte o si blocca', told: 'non parte o si blocca' },
  quality: { label: 'Si vede male', told: 'si vede male' },
  other: { label: 'Altro', told: 'ha un problema' },
};
const isReason = (value: string): value is IssueReason => Object.hasOwn(reasons, value);

/** Una persona può aggiungere più dettagli, ma non occupare lo spazio di tutti. */
const PERSONAL_NOTE = 400;
const NOTE_LINE = 40;
/** Le domande sui dettagli, riconosciute quando arriva la risposta; "Se vuoi" era quella di prima. */
const DETAILS = {
  episode: 'Scrivimi quale puntata, per esempio stagione 2 episodio 3.',
  other: 'Scrivimi che cosa non va, lo dico a Matteo.',
};
const isDetails = (question?: string): boolean =>
  !!question && (question.startsWith('Se vuoi') || Object.values(DETAILS).includes(question));

const reported = ({ title }: { title?: string }, reason: IssueReason, note = ''): Screen =>
  ending('✅ Fatto!', [
    'Ho detto a Matteo che ',
    bold(title ?? 'questo titolo'),
    ` ${reasons[reason].told}. ${note}Quando è sistemato ti scrivo io.`,
  ]);

export const showProblems = (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  season?: number
): Promise<void> => {
  const scope = season === undefined ? '' : `:${season}`;
  return say(
    deps,
    asker,
    titleQuestion(known, season === undefined ? '' : `Stagione ${season}.`, 'Che cosa non va?', [
      ...Object.entries(reasons).map(([reason, { label }]) => [
        askButton(label, 'report', known.ref, `${reason}${scope}`),
      ]),
      ...(known.ref.type === 'series'
        ? [[askButton('Manca una stagione o un episodio', 'grid', known.ref)]]
        : []),
      homeRow(),
    ])
  );
};

const isOpen = (issue: ContentIssue): boolean => ['active', 'paused'].includes(issue.status);

const openIssues = async (deps: AskDependencies): Promise<ContentIssue[]> =>
  (await tvStates(deps, 'content_issues')).filter(
    (item): item is ContentIssue => item.kind === 'issue' && isOpen(item)
  );

/** Registra subito il problema; se serve un dettaglio lo chiede dopo, così nulla va perso. */
export const reportProblem = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  arg: string
): Promise<void> => {
  const [code, seasonText] = arg.split(':');
  const reason = isReason(code) ? code : 'other';
  const user = { user: String(asker.user.id), chat: asker.chat };
  const season = /^\d{1,4}$/.test(seasonText ?? '') ? Number(seasonText) : 0;
  const open = await openIssues(deps);
  const prior = open.find(
    (item) =>
      item.imdb === known.ref.imdb &&
      item.season === season &&
      item.reason === reason &&
      item.title === known.title
  );
  const issue: ContentIssue = prior ?? {
    id: randomUUID(),
    kind: 'issue',
    imdb: known.ref.imdb,
    season,
    episodes: [],
    reason,
    note: '',
    title: known.title,
    movie: known.ref.type === 'movie',
    users: [],
    status: 'active',
    events: [],
    actions: [],
  };
  if (!issue.users.some((item) => item.user === user.user)) {
    assertCanReport(open, user.user);
    issue.users.push(user);
    issue.retryAt = 0;
    issue.deliveryAttempts = 0;
    issue.deliveryFailed = undefined;
    // Salvata prima dell'invio: se il canale non risponde, la segnalazione resta.
    await saveTvState(deps, 'content_issues', issue);
    await deliverTvIssue(deps, issue);
  }
  if (reason !== 'other' && known.ref.type === 'movie') {
    await say(deps, asker, reported(known, reason));
    return;
  }
  const question = reason === 'other' ? DETAILS.other : DETAILS.episode;
  await prompt(deps, asker, `${known.title}\n${question}`, 'Scrivi qui');
};

/** Risposta alla domanda sui dettagli; ogni altro testo resta una ricerca. */
export const addProblemNote = async (deps: AskDependencies, message: Message): Promise<boolean> => {
  const [title, question] = answeredQuestion(deps, message)?.split('\n') ?? [];
  if (!isDetails(question) || !message.from || !message.text) {
    return false;
  }
  const asker: Asker = { user: message.from, chat: message.chat.id };
  const user = String(message.from.id);
  const issue = (await openIssues(deps)).findLast(
    (item) => item.title === title && item.users.some((person) => person.user === user)
  );
  if (!issue) {
    return false;
  }
  const person = issue.users.find((item) => item.user === user)!;
  const room = Math.min(
    PERSONAL_NOTE - (person.noted ?? 0),
    MAX_NOTE - issue.note.length - (issue.note ? 1 : 0)
  );
  const whole = singleLine(message.text, Infinity);
  // Il limite conta le unità di testo salvate, quindi un'emoji può valere più di uno.
  const note = singleLine(whole.slice(0, Math.max(0, room)), PERSONAL_NOTE);
  if (!note) {
    await say(deps, asker, reported(issue, issue.reason));
    return true;
  }
  issue.note = [issue.note, note].filter(Boolean).join('\n');
  // Anche una nota di una lettera occupa una riga della scheda.
  person.noted = (person.noted ?? 0) + Math.max(note.length, NOTE_LINE);
  if (!issue.deliveryAttempts) {
    issue.retryAt = 0;
  }
  await saveTvState(deps, 'content_issues', issue);
  await deliverTvIssue(deps, issue);
  const cut =
    note.length < whole.length ? 'Ho aggiunto solo la prima parte di quello che hai scritto. ' : '';
  await say(deps, asker, reported(issue, issue.reason, cut));
  return true;
};
