import type { CallbackQuery } from 'grammy/types';
import { buildRequestRecord, requesterIds } from '../domain/request';
import { withRequestAction } from '../domain/request-actions';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import type { TvContext } from '../domain/tv-state';
import type { ResolvedDependencies } from './types';
import { assertCanRequest } from './user-limits';
import { createTvContext, saveTvState, tvButton, tvPresent } from './tv-common';
import { tryDeliverRequestLog } from './request-log-delivery';
export const prepareGenericSeries = async (query: CallbackQuery, deps: ResolvedDependencies) => {
  const match = query.data?.match(/^tv:generic-series:(tt\d{1,10})$/);
  if (!match || !query.message) {
    return false;
  }
  const context = createTvContext(query.from.id, {
    chat: query.message.chat.id,
    imdb: match[1],
    season: 1,
    mode: 'whole-generic',
  });
  await saveTvState(deps, 'series_request_batches', context);
  await tvPresent(deps, {
    chat: context.chat,
    text: `Richiesta generica dell’intera serie\nStagioni ed episodi non verificati: l’amministratore valuterà l’ambito attuale. Audio richiesto: italiano. Non segue le uscite future. Unirò la richiesta a un’eventuale pratica generica aperta per la stessa serie.\n${formatItalianImdbUrl(context.imdb)}`,
    keyboard: [
      [tvButton('Conferma richiesta generica', `tc:${context.id}`)],
      [tvButton('Annulla', `tx:${context.id}`)],
    ],
    messageId: query.message.message_id,
  });
  return true;
};
export const confirmGenericSeries = async (
  deps: ResolvedDependencies,
  context: TvContext,
  username?: string,
  messageId?: number
) => {
  if (context.consumed) {
    await tvPresent(deps, {
      chat: context.chat,
      text: 'Questa scelta è già registrata. Controlla /richieste.',
      keyboard: [],
      messageId,
    });
    return;
  }
  if (!username) {
    await tvPresent(deps, {
      chat: context.chat,
      text: 'Imposta il tuo username Telegram, poi conferma questa scelta.',
      keyboard: [[tvButton('Conferma', `tc:${context.id}`)]],
      messageId,
    });
    return;
  }
  const action = `tv:${context.id}:all`;
  let request = await deps.store.getRow({ action_id: action });
  if (!request) {
    request = await deps.store.getRow({ id: context.imdb });
    if (!request || !requesterIds(request.users).includes(context.user)) {
      await assertCanRequest(deps, context.user);
    }
    if (request) {
      const update = {
        users: [...new Set([...requesterIds(request.users), context.user])].join('&'),
        action_ids: withRequestAction(request.action_ids, action),
        delivery_status: 'pending' as const,
        delivery_next_retry_at: '',
      };
      await deps.store.updateRequest(request, update);
      request = { ...request, ...update };
    } else {
      request = {
        ...buildRequestRecord(
          {
            data: context.imdb,
            from: { id: Number(context.user), username },
            message: { date: Math.floor(Date.now() / 1000) },
          },
          deps.logChannel
        ),
        content_type: 'series',
        log_kind:
          'Serie intera generica: ambito attuale non verificato, audio italiano richiesto; nessun seguito automatico',
        action_ids: withRequestAction(undefined, action),
        delivery_status: 'pending',
      };
      await deps.store.saveRequest(request);
    }
  }
  context.consumed = true;
  await saveTvState(deps, 'series_request_batches', context);
  const delivered = await tryDeliverRequestLog(request, deps);
  await tvPresent(deps, {
    chat: context.chat,
    text: `Richiesta generica ${delivered ? 'inoltrata' : 'registrata, inoltro in attesa'}. Controlla /richieste.`,
    keyboard: [[tvButton('Le mie richieste', 'requests:active:0')]],
    messageId,
  });
};
