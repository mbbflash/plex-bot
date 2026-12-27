import { createHash } from 'node:crypto';
import type { CallbackQuery, InlineKeyboardButton } from 'grammy/types';
import type { ContentIssue } from '../domain/tv-state';
import { deliverNotificationEvents } from './tv-notifications';
import { tvStates, saveTvState, tvButton } from './tv-common';
import { issueNotice } from './ask/notices';
import { bold } from './ask/rich';
import { ALREADY_CLOSED, CHANGED, declineKeyboard } from './decline';
import { isIssueClosed, issueCard } from './issue-card';
import type { AdminCard } from './request-log-view';
import type { ResolvedDependencies } from './types';
import { isCallbackAdministrator } from './admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from './callback-feedback';
import { isMessageNotModified } from './telegram-messages';

const issueKeyboard = (issue: ContentIssue) => [
  [
    tvButton('✅ Sistemato', `ti:${issue.id}:resolved`),
    tvButton('⏸️ Ci vuole tempo', `ti:${issue.id}:paused`),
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
      ...issueNotice(issue, user.chat),
      user: user.user,
    });
  }
  await saveTvState(deps, 'content_issues', issue);
  await answer('Fatto, lo dico a chi l’ha segnalato.');
  await editIssue(deps, issue);
  await deliverNotificationEvents(deps, {
    events: issue.events,
    save: () => saveTvState(deps, 'content_issues', issue),
  });
  return true;
};
