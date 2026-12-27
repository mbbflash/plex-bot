import { requestNotificationEvents } from '../domain/request-notifications';
import type { RequestRecord } from '../domain/request';
import type { ContentIssue, TvNotification } from '../domain/tv-state';
import { logCallbackFailure } from './callback-feedback';
import { deliverNotificationEvents } from './tv-notifications';
import type { HandlerDependencies } from './types';

/** Un'esecuzione ha 50 chiamate esterne e Telegram accetta 30 messaggi al secondo. */
const NOTICES_PER_RUN = 25;

interface Notices {
  events: TvNotification[];
  save: () => Promise<void>;
}

const eventsOf = (request: RequestRecord): TvNotification[] => {
  try {
    return requestNotificationEvents(request.episode_events);
  } catch (error) {
    // Una riga illeggibile non ferma gli avvisi delle altre.
    logCallbackFailure('pending-notices', error);
    return [];
  }
};

/** Solo quelli mai tentati: chi ne ha già uno non riuscito resta al giro dei 30 minuti. */
const waiting = ({ delivered, failed, attempts }: TvNotification): boolean =>
  !delivered && !failed && attempts === 0;

const pendingNotices = async ({ store }: HandlerDependencies): Promise<Notices[]> => {
  const requests = (await store.getUnsentNotices?.()) ?? [];
  const issues = ((await store.listTvState?.('content_issues')) ?? []).filter(
    (item): item is ContentIssue => item.kind === 'issue'
  );
  return [
    ...requests.map((request): Notices => {
      const events = eventsOf(request);
      return {
        events,
        save: () => store.updateRequest(request, { episode_events: JSON.stringify(events) }),
      };
    }),
    ...issues.map((issue) => ({
      events: issue.events,
      save: async () => store.putTvState?.('content_issues', issue),
    })),
  ].filter(({ events }) => events.some(waiting));
};

/** Quando mandare il prossimo avviso mai tentato; `undefined` se non ne aspetta nessuno. */
export const nextNotice = async (deps: HandlerDependencies): Promise<number | undefined> => {
  const due = (await pendingNotices(deps)).flatMap(({ events }) =>
    events.filter(waiting).map(({ retryAt }) => retryAt)
  );
  return due.length ? Math.min(...due) : undefined;
};

/** Avvisa chi è rimasto fuori dai primi cinque, senza aspettare il giro dei 30 minuti. */
export const deliverPendingNotices = async (deps: HandlerDependencies): Promise<void> => {
  let left = NOTICES_PER_RUN;
  for (const { events, save } of await pendingNotices(deps)) {
    const chosen = events.filter(waiting);
    left -= await deliverNotificationEvents(deps, { events: chosen, save, limit: left });
    if (left <= 0) {
      return;
    }
  }
};
