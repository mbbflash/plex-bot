import { formatSeason } from '../domain/episode-code';
import {
  extractImdbId,
  formatItalianImdbUrl,
  formatLegacyRequestId,
} from '../domain/imdb-identity';
import { RequestRecord, statusLabel } from '../domain/request';
import { singleLine } from '../domain/user-text';

// Formati dei messaggi nel canale di log: il pannello admin rilegge ID e stagione da questo testo.

type LoggedRequest = Pick<RequestRecord, 'id' | 'season' | 'madeby' | 'status' | 'request_id'>;

export interface LogMessageDetails {
  users: number;
  /** Esigenze accettate; distinte dalla copertura Plex osservata. */
  kind?: string;
  /** Copertura Plex della stagione al momento della richiesta. */
  coverage?: string;
  goals?: string;
}

/** Solo uno username è un riferimento Telegram: un nome con la @ indicherebbe un estraneo. */
const creator = (madeby: string): string =>
  /^\w+$/.test(madeby) ? `@${madeby}` : singleLine(madeby, 160);

/** Messaggio di una richiesta aperta, usato da creazione, join e `/resend`. */
export const formatLogMessage = (
  request: LoggedRequest,
  { users, kind, coverage, goals }: LogMessageDetails
): string =>
  [
    `Creatore: ${creator(request.madeby)}`,
    `Richiede: ${formatItalianImdbUrl(request.id)}`,
    ...(request.season === undefined ? [] : [`Stagione: ${formatSeason(request.season)}`]),
    ...(kind ? [`Tipo: ${kind}`] : []),
    ...(goals ? [`Richieste:\n${goals}`] : []),
    ...(coverage ? [`Copertura Plex:\n${coverage}`] : []),
    `Utenti in attesa: ${users}`,
    `Stato: ${statusLabel(request.status)}`,
    ...(request.request_id ? [`Riferimento: ${request.request_id}`] : []),
  ].join('\n');

/** Messaggio senza pulsanti per un film già presente su Plex. */
export const formatSatisfiedLogMessage = (
  request: LoggedRequest,
  status: string,
  availability: string
): string =>
  `Creatore: ${creator(request.madeby)}\nRichiede: ${formatItalianImdbUrl(request.id)}\nStato: ${status}\n\n${availability}`;

/** Ricava la chiave della richiesta dal testo di un messaggio del canale di log. */
export const requestKeyFromLog = (
  text: string
): Pick<RequestRecord, 'id' | 'season'> | undefined => {
  const imdbId = extractImdbId(text);
  if (!imdbId) {
    return undefined;
  }
  const season = text.match(/Stagione:\s*S(\d+)/i)?.[1];
  return {
    id: formatLegacyRequestId(imdbId),
    ...(season === undefined ? {} : { season: Number(season) }),
  };
};
