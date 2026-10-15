import { randomUUID } from 'node:crypto';
import { deliveryPending, deliveryRetryAt } from '../domain/request-delivery';
import { isClosed, RequestRecord, requesterIds } from '../domain/request';
import { formatLogMessage } from './log-message';
import { adminKeyboard } from './admin-actions';
import { clearInlineKeyboard } from './telegram-messages';
import { deliveryMetric } from './delivery-metrics';
import type { HandlerDependencies } from './types';
import { seasonIntentLog } from '../domain/season-intent';
import { goalsFromCell, episodeList, remainingEpisodes } from '../domain/episode-goals';

type Dependencies = Pick<HandlerDependencies, 'api' | 'store' | 'logChannel'>;
interface Options {
  explicit?: boolean;
  replace?: boolean;
  now?: number;
}
const goalLog = (request: RequestRecord): string | undefined => {
  if (!request.episode_goals) {
    return undefined;
  }
  const goals = goalsFromCell(request.episode_goals);
  const states = {
    active: 'da aggiungere',
    paused: 'in attesa',
    satisfied: 'disponibile',
    denied: 'rifiutata',
  };
  const lines = goals.slice(0, 6).map((goal, index) => {
    const scope = goal.generic
      ? 'stagione richiesta, episodi non specificati'
      : episodeList(goal.episodes);
    const remaining = episodeList(remainingEpisodes(goal));
    const pending =
      !goal.generic && remainingEpisodes(goal).length && ['active', 'paused'].includes(goal.status)
        ? ` · restano ${remaining.length <= 180 ? remaining : `${remainingEpisodes(goal).length} episodi`}`
        : '';
    return `Richiesta ${index + 1}: ${scope.length <= 180 ? scope : `${goal.episodes.length} episodi (dettagli nel pannello)`} · audio ${goal.language === 'it' ? 'italiano' : 'qualsiasi lingua'} · ${states[goal.status]}${pending}`;
  });
  if (goals.length > 6) {
    lines.push(`Altre ${goals.length - 6} richieste: apri il pannello delle singole richieste.`);
  }
  if (request.legacy_verification === 'pending') {
    lines.push('Richiesta precedente: disponibilità da confermare separatamente o con Aggiunto.');
  }
  return lines.join('\n');
};

export const storedLogText = (request: RequestRecord): string =>
  formatLogMessage(request, {
    users: requesterIds(request.users).length,
    goals: goalLog(request),
    kind: request.episode_goals
      ? `${
          goalsFromCell(request.episode_goals).every((goal) => goal.generic)
            ? 'Richiesta stagione, episodi non specificati'
            : goalsFromCell(request.episode_goals).some((goal) => goal.generic)
              ? 'Episodi richiesti e verifica della stagione'
              : 'Episodi richiesti'
        }${request.season_intents ? `; ${seasonIntentLog(request.season_intents)}` : ''}`
      : request.season_intents
        ? seasonIntentLog(request.season_intents)
        : request.season === undefined
          ? request.log_kind
          : 'Richiesta stagionale generica legacy',
    coverage: request.log_coverage
      ? `${request.log_coverage}${request.log_observed_at ? `\nOsservata il ${request.log_observed_at}` : ''}`
      : request.season === undefined
        ? undefined
        : 'Copertura osservata non disponibile',
  });

const telegramDescription = (error: unknown): string =>
  error && typeof error === 'object' && 'description' in error ? String(error.description) : '';

const editKnownLog = async (request: RequestRecord, dependencies: Dependencies): Promise<void> => {
  try {
    await dependencies.api.editMessageText(
      request.chat_id!,
      Number(request.msg_id),
      storedLogText(request),
      adminKeyboard(request)
    );
  } catch (error) {
    if (!/message is not modified/i.test(telegramDescription(error))) {
      throw error;
    }
  }
};

const sendAndAssociate = async (
  request: RequestRecord,
  dependencies: Dependencies
): Promise<RequestRecord> => {
  const message = await dependencies.api.sendMessage(
    dependencies.logChannel,
    storedLogText(request)
  );
  const reference = { chat_id: String(message.chat.id), msg_id: String(message.message_id) };
  await dependencies.store.updateRequest(request, reference);
  return { ...request, ...reference };
};

/** Called only inside the serialized update boundary; all bookkeeping is durable on the row. */
export const deliverRequestLog = async (
  source: RequestRecord,
  dependencies: Dependencies,
  options: Options = {}
): Promise<boolean> => {
  let request = await dependencies.store.getRow(
    source.request_id ? { request_id: source.request_id } : source
  );
  if (!request || isClosed(request)) {
    return false;
  }
  if (!request.request_id) {
    const requestId = randomUUID();
    await dependencies.store.updateRequest(request, { request_id: requestId });
    request = { ...request, request_id: requestId };
  }
  if (!deliveryPending(request) && !options.replace) {
    return true;
  }
  let attempts = request.delivery_attempts ?? 0;
  if (attempts >= 5 || request.delivery_status === 'failed') {
    if (!options.explicit) {
      if (request.delivery_status !== 'failed') {
        await dependencies.store.updateRequest(request, { delivery_status: 'failed' });
        deliveryMetric('Failed');
      }
      return false;
    }
    attempts = 0;
  }
  const now = options.now ?? Date.now();
  if (
    !options.explicit &&
    request.delivery_next_retry_at &&
    Date.parse(request.delivery_next_retry_at) > now
  ) {
    return false;
  }
  const bookkeeping = {
    delivery_status: 'sending' as const,
    delivery_attempts: attempts + 1,
    delivery_next_retry_at: deliveryRetryAt(attempts + 1, now),
  };
  await dependencies.store.updateRequest(request, bookkeeping);
  request = { ...request, ...bookkeeping };
  const prior = { ...request };
  try {
    if (options.replace || !request.chat_id || !request.msg_id) {
      request = await sendAndAssociate(request, dependencies);
      if (options.replace && prior.chat_id && prior.msg_id) {
        await clearInlineKeyboard(dependencies.api, Number(prior.chat_id), Number(prior.msg_id));
      }
    }
    await editKnownLog(request, dependencies);
    await dependencies.store.updateRequest(request, {
      delivery_status: 'delivered',
      delivery_next_retry_at: '',
    });
    deliveryMetric('Delivered');
    return true;
  } catch (error) {
    const missing = /message to edit not found|message_id_invalid/i.test(
      telegramDescription(error)
    );
    const failed = attempts + 1 >= 5;
    await dependencies.store.updateRequest(request, {
      delivery_status: failed ? 'failed' : 'pending',
      ...(missing ? { chat_id: '', msg_id: '' } : {}),
    });
    deliveryMetric(failed ? 'Failed' : 'Pending');
    return false;
  }
};

export const tryDeliverRequestLog = async (
  request: RequestRecord,
  dependencies: Dependencies,
  options: Options = {}
): Promise<boolean> => {
  try {
    return await deliverRequestLog(request, dependencies, options);
  } catch {
    deliveryMetric('RecoveryError');
    return false;
  }
};

export const recoverRequestLogs = async (
  dependencies: Dependencies,
  now = Date.now()
): Promise<void> => {
  try {
    if (!dependencies.store.getRecoverableRequests) {
      throw new Error('Recovery store is unavailable');
    }
    for (const request of await dependencies.store.getRecoverableRequests(now)) {
      await deliverRequestLog(request, dependencies, { now });
    }
  } catch (error) {
    deliveryMetric('RecoveryError');
    throw error;
  }
};
