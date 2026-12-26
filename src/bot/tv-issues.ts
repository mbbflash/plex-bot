import { createHash, randomUUID } from 'node:crypto';
import type { CallbackQuery, InlineKeyboardButton } from 'grammy/types';
import type { ContentIssue, TvContext } from '../domain/tv-state';
import { episodeList } from '../domain/episode-goals';
import { formatSeason } from '../domain/episode-code';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { notification, deliverTvEvents } from './tv-notifications';
import { tvStates, saveTvState, tvButton, tvPresent } from './tv-common';
import { issueNotice } from './ask/notices';
import { bold } from './ask/rich';
import { ALREADY_CLOSED, CHANGED, declineKeyboard } from './decline';
import { isIssueClosed, issueCard } from './issue-card';
import type { AdminCard } from './request-log-view';
import type { ResolvedDependencies } from './types';
import { assertCanReport } from './user-limits';
import { isCallbackAdministrator } from './admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from './callback-feedback';
import { isMessageNotModified } from './telegram-messages';

const issueKeyboard = (issue: ContentIssue) => [
  [
    tvButton('✅ Sistemato', `ti:${issue.id}:resolved`),
    tvButton('⏸ Ci vuole tempo', `ti:${issue.id}:paused`),
  ],
  [tvButton('❌ Non si può sistemare', `ti:${issue.id}:denied`)],
];

/** Cambia quando cambia ciò che si legge nella scheda; vedi `isSameRequest`. */
const issueScope = ({ id, status, note, users }: ContentIssue): string =>
  createHash('sha256')
    .update(JSON.stringify([id, status, note, users.map(({ user }) => user)]))
    .digest('hex')
    .slice(0, 12);

const editIssue = async (
  deps: ResolvedDependencies,
  issue: ContentIssue,
  { text, ...options }: AdminCard = issueCard(issue),
  keyboard: InlineKeyboardButton[][] = isIssueClosed(issue) ? [] : issueKeyboard(issue)
): Promise<void> => {
  try {
    await deps.api.editMessageText(issue.log!.chat, issue.log!.message, text, {
      ...options,
      reply_markup: { inline_keyboard: keyboard },
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
};

const askIssueDecline = (deps: ResolvedDependencies, issue: ContentIssue): Promise<void> =>
  editIssue(
    deps,
    issue,
    issueCard(issue, [
      bold('Vuoi chiuderla così?'),
      '\nScrivo subito a chi l’ha segnalata che non si può sistemare, e non si può annullare.',
    ]),
    declineKeyboard(
      tvButton('❌ Sì, chiudi', `ti:${issue.id}:denied:${issueScope(issue)}`),
      `ti:${issue.id}:back`
    )
  );

export const deliverTvIssue = async (deps: ResolvedDependencies, issue: ContentIssue) => {
  if (issue.deliveryFailed || (issue.retryAt ?? 0) > Date.now()) {
    return;
  }
  if ((issue.deliveryAttempts ?? 0) >= 5) {
    issue.deliveryFailed = true;
    await saveTvState(deps, 'content_issues', issue);
    return;
  }
  issue.deliveryAttempts = (issue.deliveryAttempts ?? 0) + 1;
  issue.retryAt = Date.now() + Math.min(8, 2 ** (issue.deliveryAttempts - 1)) * 60_000;
  await saveTvState(deps, 'content_issues', issue);
  try {
    if (!issue.log) {
      const { text, ...options } = issueCard(issue);
      const message = await deps.api.sendMessage(deps.logChannel, text, options);
      issue.log = {
        chat: message.chat.id,
        message: message.message_id,
      };
      await saveTvState(deps, 'content_issues', issue);
    }
    await editIssue(deps, issue);
    issue.deliveryAttempts = 0;
    issue.retryAt = Number.MAX_SAFE_INTEGER;
  } catch (error) {
    if ((error as { error_code?: number }).error_code === 429) {
      // Troppi messaggi insieme: passa da solo e non è un tentativo fallito.
      issue.deliveryAttempts -= 1;
    } else if ((issue.deliveryAttempts ?? 0) >= 5) {
      issue.deliveryFailed = true;
    }
  }
  await saveTvState(deps, 'content_issues', issue);
};
export const confirmTvIssue = async (
  deps: ResolvedDependencies,
  context: TvContext,
  messageId?: number
) => {
  if (context.consumed) {
    await tvPresent(deps, {
      chat: context.chat,
      text: 'Questa segnalazione è già registrata.',
      keyboard: [[tvButton('Le mie segnalazioni', 'tv:issues:0')]],
      messageId: messageId,
    });
    return;
  }
  const episodes = context.goals[0]?.goal.episodes ?? [];
  const issues = await tvStates(deps, 'content_issues');
  let issue =
    issues.find(
      (item): item is ContentIssue => item.kind === 'issue' && item.actions.includes(context.id)
    ) ??
    issues.find(
      (item): item is ContentIssue =>
        item.kind === 'issue' &&
        item.status !== 'resolved' &&
        item.status !== 'denied' &&
        item.imdb === context.imdb &&
        item.season === context.season &&
        item.reason === context.issueReason &&
        item.note === (context.note ?? '') &&
        JSON.stringify(item.episodes) === JSON.stringify(episodes)
    );
  if (issue && ['resolved', 'denied'].includes(issue.status)) {
    context.consumed = true;
    await saveTvState(deps, 'series_request_batches', context);
    return;
  }
  if (!issue?.users.some((item) => item.user === context.user)) {
    assertCanReport(
      issues.filter((item): item is ContentIssue => item.kind === 'issue'),
      context.user
    );
  }
  if (!issue) {
    issue = {
      id: randomUUID(),
      kind: 'issue',
      imdb: context.imdb,
      season: context.season,
      episodes,
      reason: context.issueReason!,
      note: context.note ?? '',
      users: [],
      status: 'active',
      events: [],
      actions: [],
    };
  }
  if (!issue.users.some((item) => item.user === context.user)) {
    issue.users.push({
      user: context.user,
      chat: context.chat,
    });
    issue.actions.push(context.id);
    issue.retryAt = 0;
    await saveTvState(deps, 'content_issues', issue);
  }
  context.consumed = true;
  await saveTvState(deps, 'series_request_batches', context);
  await deliverTvIssue(deps, issue);
  await tvPresent(deps, {
    chat: context.chat,
    text: `Segnalazione registrata per ${formatSeason(issue.season)} · ${episodeList(issue.episodes)}.${issue.retryAt === Number.MAX_SAFE_INTEGER ? '' : '\nInoltro amministrativo in attesa.'}`,
    keyboard: [[tvButton('Le mie segnalazioni', 'tv:issues:0')]],
    messageId: messageId,
  });
};
export const handleTvIssueAdmin = async (
  query: CallbackQuery,
  deps: ResolvedDependencies
): Promise<boolean> => {
  const match = query.data?.match(
    /^ti:([\da-f-]{36}):(?:(resolved|paused|back)|(denied)(?::([\da-f]{12}))?)$/
  );
  if (!match || !query.message || query.message.chat.id !== Number(deps.logChannel)) {
    return false;
  }
  if (!(await isCallbackAdministrator(deps.api, query))) {
    await rejectNonAdministrator(deps.api, query.id);
    return true;
  }
  const answer = (text?: string) => acknowledgeCallback(deps.api, query.id, text);
  const issue = (await tvStates(deps, 'content_issues')).find((item) => item.id === match[1]);
  if (
    issue?.kind !== 'issue' ||
    !issue.log ||
    issue.log.chat !== query.message.chat.id ||
    issue.log.message !== query.message.message_id ||
    issue.actions.includes(query.id)
  ) {
    await answer();
    return true;
  }
  const [action, scope] = [match[2] ?? match[3], match[4]];
  if (isIssueClosed(issue)) {
    await answer(ALREADY_CLOSED);
    // Se la chiusura non era arrivata alla scheda, i pulsanti sono ancora lì.
    await editIssue(deps, issue);
    return true;
  }
  if (action === issue.status) {
    await answer('Era già così.');
    await editIssue(deps, issue);
    return true;
  }
  if (action === 'denied' && !scope) {
    await answer();
    await askIssueDecline(deps, issue);
    return true;
  }
  if (action === 'back' || (scope && scope !== issueScope(issue))) {
    await answer(scope ? CHANGED : undefined);
    await editIssue(deps, issue);
    return true;
  }
  issue.status = action as ContentIssue['status'];
  issue.actions.push(query.id);
  for (const user of issue.users) {
    issue.events.push({
      ...(deps.simpleFlow
        ? issueNotice(issue, user.chat)
        : notification(
            user.chat,
            `Segnalazione ${issue.reason} · ${formatSeason(issue.season)} · ${episodeList(issue.episodes)}: ${issue.status === 'resolved' ? 'risolta' : issue.status === 'paused' ? 'in attesa' : 'rifiutata'}.\n${formatItalianImdbUrl(issue.imdb)}`
          )),
      user: user.user,
    });
  }
  await saveTvState(deps, 'content_issues', issue);
  await answer('Fatto, lo dico a chi l’ha segnalato.');
  await editIssue(deps, issue);
  await deliverTvEvents(deps, {
    events: issue.events,
    save: () => saveTvState(deps, 'content_issues', issue),
  });
  return true;
};
export const showTvIssues = async (
  deps: ResolvedDependencies,
  target: {
    user: number;
    chat: number;
    page: number;
    messageId?: number;
  }
) => {
  const { user, chat, page, messageId } = target;
  const issues = (await tvStates(deps, 'content_issues')).filter(
    (item): item is ContentIssue =>
      item.kind === 'issue' && item.users.some((u) => u.user === String(user))
  );
  const pages = Math.max(1, Math.ceil(issues.length / 5)),
    index = Math.min(page, pages - 1);
  const keyboard = [[tvButton('Le mie richieste', 'requests:active:0')]];
  if (index > 0) {
    keyboard.unshift([tvButton('◀', `tv:issues:${index - 1}`)]);
  }
  if (index + 1 < pages) {
    keyboard.unshift([tvButton('▶', `tv:issues:${index + 1}`)]);
  }
  await tvPresent(deps, {
    chat: chat,
    text: `Le tue segnalazioni · ${index + 1}/${pages}\n\n${
      issues
        .slice(index * 5, index * 5 + 5)
        .map(
          (issue) =>
            `${formatSeason(issue.season)} · ${episodeList(issue.episodes)} · ${issue.reason}\nStato: ${issue.status}\n${formatItalianImdbUrl(issue.imdb)}`
        )
        .join('\n\n') || 'Nessuna segnalazione.'
    }`,
    keyboard: keyboard,
    messageId: messageId,
  });
};
