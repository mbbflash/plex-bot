import type { PlexServerStatusResult } from '../../domain/plex-server-status';
import type { HandlerDependencies } from '../types';
import { contactButtons } from '../contact';
import {
  askButton,
  backButton,
  kindButtons,
  showCard,
  type AskDependencies,
  type Asker,
} from './card';
import * as text from './texts';

/** I bottoni restano sempre sotto la tastiera: nessun comando da ricordare. */
export const mainKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: text.KINDS.movie }, { text: text.KINDS.series }],
      [{ text: text.MY_REQUESTS }, { text: text.HELP }],
    ],
    is_persistent: true,
    resize_keyboard: true,
    input_field_placeholder: 'Scrivi un titolo',
  },
};

export const sendWelcome = (deps: Pick<HandlerDependencies, 'api'>, chat: number) =>
  deps.api.sendMessage(chat, text.welcome, mainKeyboard);

const plexLines: Record<PlexServerStatusResult, string> = {
  up: 'Plex è acceso e risponde. Prova a chiudere l’app e a riaprirla; se non basta, scrivi a Matteo.',
  unreachable:
    'In questo momento Plex non risponde, non dipende da te. Riprova tra un po’; se continua, scrivi a Matteo.',
  unknown: 'Ora non riesco a controllare Plex. Riprova tra un po’ o scrivi a Matteo.',
};

export const showHelp = async (
  deps: AskDependencies,
  asker: Asker,
  topic?: string
): Promise<void> => {
  const back = backButton('help');
  if (topic === 'plex') {
    const status = await deps.plexStatus.check();
    await showCard(deps, asker, {
      body: plexLines[status],
      keyboard: contactButtons().map((button) => [button]),
      back,
    });
    return;
  }
  if (topic === 'title') {
    await showCard(deps, asker, {
      body: 'Scegli che cosa cerchi e scrivimi il titolo. Quando lo trovo, premi "Ha un problema" o "Mi serve altro".',
      keyboard: [kindButtons()],
      back,
    });
    return;
  }
  await showCard(deps, asker, {
    body: 'Per chiedere qualcosa premi Film oppure Serie TV / Anime e scrivimi il titolo. Se invece qualcosa non va, scegli qui sotto. Se ti perdi, premi sempre 🏠 Ricomincia.',
    keyboard: [
      [askButton('Plex non si apre', 'help', undefined, 'plex')],
      [askButton('Un film o una serie ha un problema', 'help', undefined, 'title')],
      ...contactButtons().map((button) => [button]),
      ...(deps.donationUrl ? [[{ text: 'Dai una mano con le spese', url: deps.donationUrl }]] : []),
    ],
  });
};
