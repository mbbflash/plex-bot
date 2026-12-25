import { isClosed, requesterIds } from '../domain/request';
import type { ContentIssue, SeriesFollow } from '../domain/tv-state';
import {
  MAX_DAILY_REQUESTS,
  MAX_FOLLOWS,
  MAX_OPEN_ISSUES,
  MAX_OPEN_REQUESTS,
  UserLimitError,
} from '../domain/user-limits';
import type { HandlerDependencies } from './types';

const DAY_MS = 24 * 60 * 60_000;

/** Prima di aprire una richiesta o di unirsi a quella di altri. */
export const assertCanRequest = async (
  { store }: Pick<HandlerDependencies, 'store'>,
  user: number | string
): Promise<void> => {
  const rows = await store.getRowsByUser(user);
  if (rows.filter((row) => !isClosed(row)).length >= MAX_OPEN_REQUESTS) {
    throw new UserLimitError(
      `Hai già ${MAX_OPEN_REQUESTS} richieste aperte. Aspetta che ne arrivi qualcuna, oppure annullane una.`
    );
  }
  // Il primo ID è di chi ha creato la richiesta; anche quelle annullate occupano una riga.
  const today = rows.filter(
    (row) =>
      requesterIds(row.users)[0] === String(user) && Date.parse(row.timestamp) > Date.now() - DAY_MS
  );
  if (today.length >= MAX_DAILY_REQUESTS) {
    throw new UserLimitError('Per oggi hai fatto molte richieste. Riprova domani.');
  }
};

export const assertCanFollow = (active: SeriesFollow[], added: number): void => {
  if (active.length + added > MAX_FOLLOWS) {
    throw new UserLimitError(
      `Segui già ${active.length} stagioni, il massimo è ${MAX_FOLLOWS}. Disattivane qualcuna e riprova.`
    );
  }
};

export const assertCanReport = (issues: ContentIssue[], user: string): void => {
  const open = issues.filter(
    (issue) =>
      ['active', 'paused'].includes(issue.status) && issue.users.some((item) => item.user === user)
  );
  if (open.length >= MAX_OPEN_ISSUES) {
    throw new UserLimitError(
      'Hai già molte segnalazioni aperte. Aspetta che ne venga sistemata qualcuna.'
    );
  }
};

/** Un limite raggiunto si spiega in chat; ogni altro errore prosegue. */
export const explainLimits =
  <Input>(
    api: HandlerDependencies['api'],
    chatOf: (input: Input) => number | undefined,
    handle: (input: Input) => Promise<void>
  ) =>
  async (input: Input): Promise<void> => {
    try {
      await handle(input);
    } catch (error) {
      const chat = chatOf(input);
      if (!(error instanceof UserLimitError) || chat === undefined) {
        throw error;
      }
      await api.sendMessage(chat, error.message);
    }
  };
