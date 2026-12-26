import { randomUUID } from 'node:crypto';
import type { CallbackQuery } from 'grammy/types';
import { MAX_NOTE, type ContentIssue, type TvContext } from '../domain/tv-state';
import { singleLine } from '../domain/user-text';
import { episodeList } from '../domain/episode-goals';
import { formatSeason } from '../domain/episode-code';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { notification, deliverTvEvents } from './tv-notifications';
import { tvStates, saveTvState, tvButton, tvPresent } from './tv-common';
import { issueNotice, issueScope } from './ask/notices';
import type { ResolvedDependencies } from './types';
import { assertCanReport } from './user-limits';
import { isCallbackAdministrator } from './admin-access';
import { rejectNonAdministrator } from './callback-feedback';
import { isMessageNotModified } from './telegram-messages';
const issueKeyboard = (issue: ContentIssue) => ({
  link_preview_options: { is_disabled: true },
  reply_markup: {
    inline_keyboard: [
      [
        tvButton('RISOLTO', `ti:${issue.id}:resolved`),
        tvButton('IN ATTESA', `ti:${issue.id}:paused`),
        tvButton('RIFIUTA', `ti:${issue.id}:denied`),
      ],
    ],
  },
});
const MAX_NOTE_LINES = 3_000;

/**
 * Le parole di chi segnala restano riconoscibili e non possono sembrare campi della scheda. Se
 * sono troppe per un messaggio di Telegram restano le più recenti.
 */
const noteLines = ({ note }: ContentIssue): string => {
  const lines = note
    .split('\n')
    .map((line) => singleLine(line, MAX_NOTE))
    .filter(Boolean)
    .map((line) => `Nota di chi segnala: “${line}”\n`);
  while (lines.join('').length > MAX_NOTE_LINES) {
    lines.shift();
  }
  return lines.join('');
};
const issueText = (issue: ContentIssue) =>
  `Segnalazione: ${issue.reason}\n${issue.title ? `${issue.title}\n` : ''}${formatItalianImdbUrl(issue.imdb)}\n${issue.title ? issueScope(issue) : `${formatSeason(issue.season)} · ${episodeList(issue.episodes)}`}\n${noteLines(issue)}Interessati: ${issue.users.length}\nStato: ${issue.status}\nRiferimento: ${issue.id}`;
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
      const message = await deps.api.sendMessage(deps.logChannel, issueText(issue), {
        link_preview_options: {
          is_disabled: true,
        },
      });
      issue.log = {
        chat: message.chat.id,
        message: message.message_id,
      };
      await saveTvState(deps, 'content_issues', issue);
    }
    await deps.api.editMessageText(
      issue.log.chat,
      issue.log.message,
      issueText(issue),
      issueKeyboard(issue)
    );
    issue.deliveryAttempts = 0;
    issue.retryAt = Number.MAX_SAFE_INTEGER;
  } catch (error) {
    if (isMessageNotModified(error)) {
      issue.deliveryAttempts = 0;
      issue.retryAt = Number.MAX_SAFE_INTEGER;
    } else if ((error as { error_code?: number }).error_code === 429) {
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
  const match = query.data?.match(/^ti:([\da-f-]{36}):(resolved|paused|denied)$/);
  if (!match || !query.message || query.message.chat.id !== Number(deps.logChannel)) {
    return false;
  }
  if (!(await isCallbackAdministrator(deps.api, query))) {
    await rejectNonAdministrator(deps.api, query.id);
    return true;
  }
  await deps.api.answerCallbackQuery(query.id);
  const issue = (await tvStates(deps, 'content_issues')).find((item) => item.id === match[1]);
  if (
    issue?.kind !== 'issue' ||
    !issue.log ||
    issue.log.chat !== query.message.chat.id ||
    issue.log.message !== query.message.message_id ||
    ['resolved', 'denied'].includes(issue.status) ||
    issue.status === match[2] ||
    issue.actions.includes(query.id)
  ) {
    return true;
  }
  issue.status = match[2] as ContentIssue['status'];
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
  await deps.api.editMessageText(
    issue.log.chat,
    issue.log.message,
    issueText(issue),
    issue.status === 'paused'
      ? issueKeyboard(issue)
      : {
          reply_markup: {
            inline_keyboard: [],
          },
        }
  );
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
