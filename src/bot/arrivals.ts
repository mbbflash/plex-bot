import type { InlineKeyboardButton } from 'grammy/types';
import { extractImdbId } from '../domain/imdb-identity';
import { isClosed, requesterIds, type RequestRecord } from '../domain/request';
import { bold, rich, type Piece } from './ask/rich';
import { requestLink } from './open-list';
import type { HandlerDependencies } from './types';

/** Chiuderli insieme deve stare nelle 50 chiamate esterne di un'esecuzione. */
const MAX_FILMS = 5;

const states: Partial<Record<string, string>> = {
  completata: '✅ chiuso',
  declinata: '❌ rifiutato',
  annullata: '🚫 annullato',
};

const filmLine = (request: RequestRecord, index: number): Piece[] => {
  const people = requesterIds(request.users).length;
  return [
    `\n${index + 1}. `,
    requestLink(request),
    ` · ${states[request.status ?? ''] ?? `chiesto da ${people === 1 ? '1 persona' : `${people} persone`}`}`,
  ];
};

const button = (text: string, action: string | number): InlineKeyboardButton => ({
  text,
  callback_data: `ar:${action}`,
});

/**
 * Il messaggio com'è adesso. I numeri restano al loro posto anche dopo una chiusura: un doppio tocco
 * non deve finire sul film accanto.
 */
export const arrivalsMessage = (requests: RequestRecord[], postponed = false) => {
  const open = requests.filter((request) => !isClosed(request));
  const single = requests.length === 1;
  const ask = open.length > 0 && !postponed;
  return {
    ...rich([
      '👀 ',
      bold(single ? 'Questo film chiesto ora è su Plex' : 'Questi film chiesti ora sono su Plex'),
      '\n',
      ...requests.flatMap(filmLine),
      ...(ask
        ? [`\n\nSe ${single ? 'va' : 'vanno'} bene, avviso io chi ${single ? 'lo' : 'li'} aspetta.`]
        : []),
      ...(open.length && postponed ? ['\n\nNon ancora. Quando vuoi li trovi in /aperte.'] : []),
    ]),
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: ask
        ? [
            [button(single ? '✅ Chiudi e avvisa' : '✅ Chiudi tutti e avvisa', 'all')],
            ...(single
              ? []
              : [
                  requests.map((request, index) =>
                    button(isClosed(request) ? `✅ ${index + 1}` : `Solo ${index + 1}`, index)
                  ),
                ]),
            [button('Non ancora', 'no')],
          ]
        : [],
    },
  };
};

/** Propone, senza chiudere nulla: se il film va bene lo decide chi gestisce il bot. */
export const announceArrivals = async ({
  api,
  store,
  logChannel,
  arrivals,
  films,
}: HandlerDependencies): Promise<void> => {
  if (!arrivals || !films) {
    return;
  }
  const proposed = arrivals.proposed();
  const waiting = ((await store.getOpenRequests?.()) ?? []).filter(
    ({ request_id: id, season, content_type: type }) =>
      id && season === undefined && type !== 'series' && !proposed.has(id)
  );
  // Senza film da cercare non si apre nemmeno l'elenco della libreria.
  const library = waiting.length ? films() : undefined;
  const arrived = waiting
    .filter(({ id }) => library?.has(extractImdbId(id) ?? ''))
    .slice(0, MAX_FILMS);
  if (!arrived.length) {
    return;
  }
  const { text, ...options } = arrivalsMessage(arrived);
  const { message_id: message } = await api.sendMessage(logChannel, text, options);
  arrivals.add(
    message,
    arrived.map(({ request_id: id }) => id!)
  );
};
