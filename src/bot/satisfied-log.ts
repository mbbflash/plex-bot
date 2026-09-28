import type { CallbackQuery } from 'grammy/types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import type { AvailabilityResult } from '../domain/plex-availability';
import { formatAvailability } from '../domain/plex-format';
import { buildRequestRecord, formatSeason, RequestRecord } from '../domain/request';
import * as template from './templates';
import type { HandlerDependencies } from './types';

const satisfiedLogText = (request: RequestRecord, availability: AvailabilityResult): string =>
  `Creatore: @${request.madeby}\nRichiede: ${formatItalianImdbUrl(request.id)}\nStato: ${template.satisfiedLogStatus}\n\n${formatAvailability(availability)}`;

/**
 * Registra come completata una richiesta di contenuto già presente e la annuncia nel canale di
 * log senza pulsanti. Il messaggio viene pubblicato prima della riga, così la riga nasce con il
 * riferimento necessario a un eventuale ritiro. È best-effort: restituisce l'id del messaggio
 * soltanto se sia la pubblicazione sia la scrittura sono riuscite.
 */
export const logSatisfiedRequest = async (
  dependencies: HandlerDependencies,
  query: CallbackQuery,
  imdbId: string,
  availability: AvailabilityResult
): Promise<number | undefined> => {
  const message = query.message;
  if (!message || !query.from.username) {
    return undefined;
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
    // Senza messaggio di log la riga viene comunque salvata, ma non potrà essere ritirata.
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
    return undefined;
  }
  return logMessage?.message_id;
};

interface RetractionRequest {
  imdbId: string;
  season: number;
  userId: number;
  username: string;
  logMsgId: number;
}

/**
 * Ritira il log "già soddisfatta" quando l'utente lo converte in una richiesta stagionale.
 * Il canale viene toccato soltanto dopo che lo store ha validato e cancellato la riga.
 */
export const retractSatisfiedLog = async (
  dependencies: HandlerDependencies,
  { imdbId, season, userId, username, logMsgId }: RetractionRequest
): Promise<void> => {
  const { api, logChannel, store } = dependencies;
  try {
    const deleted = await store.deleteSatisfiedRequest({
      logMsgId,
      chatId: logChannel,
      imdbId,
      userId,
    });
    if (!deleted) {
      return;
    }
  } catch {
    return;
  }
  try {
    await api.deleteMessage(logChannel, logMsgId);
  } catch {
    try {
      await api.editMessageText(
        logChannel,
        logMsgId,
        `Creatore: @${username}\nRichiede: ${formatItalianImdbUrl(imdbId)}\nStato: ${template.retractedLogStatus(formatSeason(season))}`
      );
    } catch {
      // Il ritiro è best-effort: l'esito della richiesta stagionale è già stato comunicato.
    }
  }
};
