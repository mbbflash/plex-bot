import type { ContentIssue } from '../domain/tv-state';
import { tvStates, saveTvState } from './tv-common';
import { deliverTvIssue } from './tv-issues';
import { deliverNotificationEvents } from './tv-notifications';
import type { ResolvedDependencies } from './types';
import { logCallbackFailure } from './callback-feedback';

const MAX_FAILURES = 5;

const issueDueAt = (issue: ContentIssue): number =>
  Math.min(
    ...issue.events
      .filter((event) => !event.delivered && !event.failed)
      .map((event) => event.retryAt),
    !issue.deliveryFailed && !['resolved', 'denied'].includes(issue.status)
      ? (issue.retryAt ?? 0)
      : Infinity
  );

/** Oldest actual work first: completed rows and repeated failures cannot starve later issues. */
export const recoverOneIssue = async (deps: ResolvedDependencies, deadline: number) => {
  const now = Date.now();
  const due = (await tvStates(deps, 'content_issues'))
    .filter((item): item is ContentIssue => item.kind === 'issue' && issueDueAt(item) <= now)
    .toSorted(
      (left, right) => issueDueAt(left) - issueDueAt(right) || left.id.localeCompare(right.id)
    );
  // Una segnalazione che non si riesce a salvare non deve bloccare quelle degli altri.
  for (const issue of due.slice(0, MAX_FAILURES)) {
    if (Date.now() >= deadline) {
      return;
    }
    try {
      await recoverIssue(deps, issue, deadline);
      return;
    } catch (error) {
      logCallbackFailure('issue-recovery', error);
    }
  }
};

const recoverIssue = async (
  deps: ResolvedDependencies,
  issue: ContentIssue,
  deadline: number
): Promise<void> => {
  if (!['resolved', 'denied'].includes(issue.status)) {
    await deliverTvIssue(deps, issue);
  }
  await deliverNotificationEvents(deps, {
    events: issue.events,
    save: () => saveTvState(deps, 'content_issues', issue),
    deadline,
  });
};
