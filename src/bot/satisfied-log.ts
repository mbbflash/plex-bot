import type { CallbackQuery } from 'grammy/types';
import type { AvailabilityResult } from '../domain/plex-availability';
import { formatAvailability } from '../domain/plex-format';
import { buildRequestRecord, RequestRecord } from '../domain/request';
import { withRequestAction } from '../domain/request-actions';
import { formatSatisfiedLogMessage } from './log-message';
import * as template from './templates';
import type { HandlerDependencies } from './types';
import { extractImdbId } from '../domain/imdb-identity';
import { assertCanRequest } from './user-limits';

/** Ripetere la conferma dello stesso film, o farne moltissime, non deve riempire il canale. */
const alreadyLogged = async (
  dependencies: HandlerDependencies,
  user: number,
  imdbId: string
): Promise<boolean> => {
  try {
    await assertCanRequest(dependencies, user);
    return (await dependencies.store.getRowsByUser(user)).some(
      (row) =>
        row.status === 'completata' &&
        row.season === undefined &&
        extractImdbId(row.id) === imdbId &&
        Date.parse(row.timestamp) > Date.now() - 24 * 60 * 60_000
    );
  } catch {
    return true;
  }
};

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
  if (await alreadyLogged(dependencies, query.from.id, imdbId)) {
    return;
  }
  const record: RequestRecord = {
    ...buildRequestRecord(
      {
        data: imdbId,
        from: { id: query.from.id, username: query.from.username },
        // Non la data del messaggio premuto: con quella i limiti di un giorno non varrebbero.
        message: { date: Math.floor(Date.now() / 1000) },
      },
      logChannel
    ),
    status: 'completata',
    action_ids: withRequestAction(undefined, query.id),
  };
  let logMessage: { chat: { id: number }; message_id: number } | undefined;
  try {
    logMessage = await api.sendMessage(
      logChannel,
      formatSatisfiedLogMessage(
        record,
        template.satisfiedLogStatus,
        formatAvailability(availability)
      )
    );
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
