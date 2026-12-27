import { logCallbackFailure } from '../callback-feedback';
import { creator, linkedTitle } from '../request-log-view';
import type { AskDependencies, Asker, KnownTitle } from './card';
import { askerName } from './requests';
import { rich } from './rich';

/**
 * Dice a chi gestisce il bot che qualcuno cercava un titolo già su Plex. Parte dopo la risposta alla
 * persona, che non deve accorgersi di un errore. Il sì a "È questo?" serve anche solo a controllare,
 * quindi l'avviso non parla di una richiesta.
 */
export const tellPresent = async (
  { api, logChannel, presentNotices }: AskDependencies,
  { user }: Asker,
  { ref, title, year }: KnownTitle,
  season?: number
): Promise<void> => {
  const notice = { user: user.id, imdb: ref.imdb, season };
  const film = ref.type === 'movie';
  try {
    if (!presentNotices?.allows(notice)) {
      return;
    }
    const { text, entities } = rich([
      '👀 ',
      linkedTitle(ref.imdb, title),
      year ? ` (${year})` : '',
      ...(season === undefined ? [] : [' · ', { text: `stagione ${season}`, bold: true } as const]),
      `\n${film ? 'Lo' : 'La'} cercava ${creator(askerName(user))} · c’è già ${film || season !== undefined ? '' : 'tutta '}su Plex`,
    ]);
    await api.sendMessage(logChannel, text, {
      entities,
      disable_notification: true,
      link_preview_options: { is_disabled: true },
    });
    presentNotices.add(notice);
  } catch (error) {
    logCallbackFailure('present-notice', error);
  }
};
