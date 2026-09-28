import type { CallbackQuery } from 'grammy/types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import type { AvailabilityResult } from '../domain/plex-availability';
import { formatAvailability } from '../domain/plex-format';
import { buildRequestRecord, RequestRecord } from '../domain/request';
import * as template from './templates';
import type { HandlerDependencies } from './types';

const satisfiedLogText = (request: RequestRecord, availability: AvailabilityResult): string =>
  `Creatore: @${request.madeby}\nRichiede: ${formatItalianImdbUrl(request.id)}\nStato: ${template.satisfiedLogStatus}\n\n${formatAvailability(availability)}`;

/**
 * Registra come completata la richiesta di un film già presente e la annuncia nel canale di log
 * senza pulsanti. Il messaggio viene pubblicato prima della riga, così la riga nasce con il suo
 * riferimento. È best-effort: nessun errore raggiunge l'utente.
 */
export const logSatisfiedRequest = async (
  dependencies: HandlerDependencies,
  query: CallbackQuery,
  imdbId: string,
  availability: AvailabilityResult
): Promise<void> => {
  const message = query.message;
  if (!message || !query.from.username) {
    return;
  }
  const { api, logChannel, store } = dependencies;
  const record: RequestRecord = {
    ...buildRequestRecord(
      {
        data: imdbId,
        from: { id: query.from.id, username: query.from.username },
        message: { date: message.date },
      },
      logChannel
    ),
    status: 'completata',
  };
  let logMessage: { chat: { id: number }; message_id: number } | undefined;
  try {
    logMessage = await api.sendMessage(logChannel, satisfiedLogText(record, availability));
  } catch {
    // Senza messaggio di log la riga viene comunque salvata, priva di riferimento.
  }
  try {
    await store.saveRequest(
      logMessage
        ? {
            ...record,
            chat_id: String(logMessage.chat.id),
            msg_id: String(logMessage.message_id),
          }
        : record
    );
  } catch {
    // Registrazione non riuscita: l'utente riceverà comunque l'esito di disponibilità.
  }
};
