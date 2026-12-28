import type { CallbackQuery } from 'grammy/types';
import { isBotAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import type { SagasView } from '../sagas-view';
import type { HandlerDependencies } from '../types';

/** Un elenco di saghe, una saga aperta, o ciò che si nasconde (`y`) e si fa tornare (`z`). */
const pattern =
  /^sg:(?:(?<start>go|new)|(?<list>[ln]):(?<page>\d{1,3})|(?<open>[shyz]):(?<saga>Q\d{1,12}):(?<part>\d{1,3})(?::(?<id>Q\d{1,12}|tt\d{1,12}))?)$/;

/** "Seguiti e spin-off", le sue pagine e "Non mi interessa", nel canale di chi gestisce. */
export const handleSagasCallback = async (
  query: CallbackQuery,
  deps: HandlerDependencies
): Promise<boolean> => {
  const groups = query.data?.match(pattern)?.groups;
  if (!groups || !query.message) {
    return false;
  }
  const { api, sagas, logChannel } = deps;
  const { chat, message_id: message } = query.message;
  if (String(chat.id) !== logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(api, query.id);
    return true;
  }
  const answer = (text?: string) => acknowledgeCallback(api, query.id, text);
  if (!sagas) {
    await answer('Questo controllo non è attivo; serve Plex configurato.');
    return true;
  }
  const { start, list, page, open, saga, part, id } = groups;
  if (start) {
    const started = await sagas.start(start === 'go' ? message : undefined);
    await answer(
      started ? undefined : 'Sto già controllando; il risultato arriva in questo canale.'
    );
    return true;
  }
  const view: SagasView = list
    ? { screen: list === 'l' ? 'list' : 'hidden', page: Number(page) }
    : { screen: open === 's' ? 'saga' : 'choose', saga, page: Number(part) };
  const shown = id
    ? await sagas.hide(message, view, id, open === 'y')
    : await sagas.show(message, view);
  await answer(shown ? undefined : 'Questo elenco è vecchio. Premi «Rifai il controllo».');
  return true;
};
