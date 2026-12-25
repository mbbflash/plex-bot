import { randomUUID } from 'node:crypto';
import type { Message } from 'grammy/types';
import type { ContentIssue, IssueReason } from '../../domain/tv-state';
import { saveTvState, tvStates } from '../tv-common';
import { deliverTvIssue } from '../tv-issues';
import { askButton, showCard, type AskDependencies, type Asker, type KnownTitle } from './card';

const reasons: { reason: IssueReason; label: string }[] = [
  { reason: 'audio', label: 'Non è in italiano' },
  { reason: 'subtitles', label: 'Mancano i sottotitoli' },
  { reason: 'file', label: 'Non parte o si blocca' },
  { reason: 'quality', label: 'Si vede male' },
  { reason: 'other', label: 'Altro' },
];

const NOTE_LIMIT = 500;
const thanks = 'Grazie, l’ho detto a Matteo.';

export const showProblems = (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  season?: number
): Promise<void> =>
  showCard(deps, asker, {
    title: known.title,
    body: `${season === undefined ? '' : `Stagione ${season}. `}Che cosa non va?`,
    keyboard: [
      ...reasons.map(({ reason, label }) => [
        askButton(
          label,
          'report',
          known.ref,
          `${reason}${season === undefined ? '' : `:${season}`}`
        ),
      ]),
      [askButton('Indietro', 'view', known.ref)],
    ],
  });

const isOpen = (issue: ContentIssue): boolean => ['active', 'paused'].includes(issue.status);

const openIssues = async (deps: AskDependencies): Promise<ContentIssue[]> =>
  (await tvStates(deps, 'content_issues')).filter(
    (item): item is ContentIssue => item.kind === 'issue' && isOpen(item)
  );

/** Registra il problema con un tocco; i dettagli sono facoltativi e arrivano dopo. */
export const reportProblem = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  arg: string
): Promise<void> => {
  const [code, seasonText] = arg.split(':');
  const reason = reasons.find((item) => item.reason === code)?.reason ?? 'other';
  const user = { user: String(asker.user.id), chat: asker.chat };
  const season = Number(seasonText ?? 0);
  const prior = (await openIssues(deps)).find(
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
    issue.users.push(user);
    issue.retryAt = 0;
    await deliverTvIssue(deps, issue);
  }
  await showCard(deps, asker, { title: known.title, body: thanks });
  const detail =
    known.ref.type === 'movie'
      ? 'Se vuoi aggiungere qualcosa, scrivimelo qui.'
      : 'Se vuoi, scrivimi qui quale puntata era.';
  await deps.api.sendMessage(asker.chat, `${known.title}\n${detail}`, {
    reply_markup: { force_reply: true, input_field_placeholder: 'Facoltativo' },
  });
};

/** Risposta facoltativa alla domanda precedente; ogni altro testo resta una ricerca. */
export const addProblemNote = async (deps: AskDependencies, message: Message): Promise<boolean> => {
  const prompt = message.reply_to_message;
  const [title, question] = prompt?.text?.split('\n') ?? [];
  if (!prompt?.from?.is_bot || !question?.startsWith('Se vuoi') || !message.from || !message.text) {
    return false;
  }
  const user = String(message.from.id);
  const issue = (await openIssues(deps)).findLast(
    (item) => item.title === title && item.users.some((person) => person.user === user)
  );
  if (!issue) {
    return false;
  }
  issue.note = [issue.note, message.text].filter(Boolean).join('\n').slice(0, NOTE_LIMIT);
  issue.retryAt = 0;
  await saveTvState(deps, 'content_issues', issue);
  await deliverTvIssue(deps, issue);
  await deps.api.sendMessage(message.chat.id, 'Aggiunto. Ti scrivo io quando è sistemato.');
  return true;
};
