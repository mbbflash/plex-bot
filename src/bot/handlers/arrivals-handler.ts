import type { CallbackQuery } from 'grammy/types';
import { isClosed, type RequestRecord } from '../../domain/request';
import { isBotAdministrator } from '../admin-access';
import { arrivalsMessage } from '../arrivals';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { ALREADY_CLOSED, TOLD } from '../decline';
import { deliverLegacyRequestEffects } from '../request-notifications';
import { isMessageNotModified } from '../telegram-messages';
import type { HandlerDependencies } from '../types';
import { saveOutcome } from './log-channel-handler';

/** I pulsanti sotto i film arrivati; dicono che cosa fare, il messaggio dice di quali richieste. */
export const handleArrivalsCallback = async (
  query: CallbackQuery,
  deps: HandlerDependencies
): Promise<boolean> => {
  const action = query.data?.match(/^ar:(all|no|\d)$/)?.[1];
  if (!action || !query.message) {
    return false;
  }
  const { api, store, logChannel, arrivals } = deps;
  const { chat, message_id: messageId } = query.message;
  if (String(chat.id) !== logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(api, query.id);
    return true;
  }
  const requests = await Promise.all(
    (arrivals?.listed(messageId) ?? []).map((id) => store.getRow({ request_id: id }))
  );
  const films = requests.filter((request) => request !== undefined);
  if (!films.length || films.length < requests.length) {
    await acknowledgeCallback(api, query.id, 'Questo elenco è vecchio. Usa le schede dei film.');
    return true;
  }
  const chosen = films.filter(
    (film, index) => !isClosed(film) && (action === 'all' || action === String(index))
  );
  const closed: RequestRecord[] = [];
  for (const film of chosen) {
    closed.push(await saveOutcome(deps, film, 'success'));
  }
  const postponed = action === 'no';
  await acknowledgeCallback(
    api,
    query.id,
    postponed ? 'Va bene, restano aperti.' : chosen.length ? TOLD : ALREADY_CLOSED
  );
  const now = films.map(
    (film) => closed.find((item) => item.request_id === film.request_id) ?? film
  );
  const { text, ...options } = arrivalsMessage(now, postponed);
  try {
    await api.editMessageText(chat.id, messageId, text, options);
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
  for (const film of closed) {
    await deliverLegacyRequestEffects(deps, film);
  }
  return true;
};
