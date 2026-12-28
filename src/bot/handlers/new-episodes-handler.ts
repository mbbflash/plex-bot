import type { CallbackQuery } from 'grammy/types';
import { isBotAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import type { HandlerDependencies } from '../types';

/** "Cerca episodi nuovi", "Rifai il controllo" e le pagine dei due elenchi, nel canale di chi gestisce. */
export const handleNewEpisodesCallback = async (
  query: CallbackQuery,
  deps: HandlerDependencies
): Promise<boolean> => {
  // `f` apre l'elenco delle serie finite.
  const [, action, old, page] = query.data?.match(/^ne:(go|new|(f?)(\d{1,3}))$/) ?? [];
  if (!action || !query.message) {
    return false;
  }
  const { api, newEpisodes, logChannel } = deps;
  const { chat, message_id: message } = query.message;
  if (String(chat.id) !== logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(api, query.id);
    return true;
  }
  const answer = (text?: string) => acknowledgeCallback(api, query.id, text);
  if (!newEpisodes) {
    await answer('Questo controllo non è attivo; servono TMDB e Plex configurati.');
  } else if (action === 'go' || action === 'new') {
    const started = await newEpisodes.start(action === 'go' ? message : undefined);
    await answer(
      started ? undefined : 'Sto già controllando; il risultato arriva in questo canale.'
    );
  } else {
    const shown = await newEpisodes.turn(message, Number(page), Boolean(old));
    await answer(shown ? undefined : 'Questo elenco è vecchio. Premi «Rifai il controllo».');
  }
  return true;
};
