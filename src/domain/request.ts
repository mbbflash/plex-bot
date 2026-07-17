import moment from 'moment';

/** Stati persistiti nel foglio Google per ogni richiesta Plex. */
export type RequestStatus = '' | 'attesa' | 'completata' | 'declinata';

/** Rappresentazione indipendente da Telegram e Google Sheets di una richiesta. */
export interface RequestRecord {
  id: string;
  madeby: string;
  users: string;
  timestamp: string;
  chat_id?: string;
  msg_id?: string;
  status?: RequestStatus;
}

/** Dati minimi, già validati dall'handler, necessari per creare una richiesta. */
interface RequestSource {
  data: string;
  from: { id: number; username: string };
  message: { date: number };
}

const statusLabels: Record<RequestStatus, string> = {
  '': '📨 Nuova',
  attesa: '⏸ In attesa',
  completata: '✅ Completata',
  declinata: '❌ Declinata',
};

const closedStatuses: RequestStatus[] = ['completata', 'declinata'];

/** Converte una callback Telegram validata nel record salvato sul foglio. */
export const buildRequestRecord = (
  source: RequestSource,
  logChannel: string,
  timeFormat: string
): RequestRecord => ({
  id: `imdb.com/title/${source.data}`,
  madeby: source.from.username,
  users: String(source.from.id),
  timestamp: moment.unix(source.message.date).format(timeFormat),
  chat_id: logChannel,
});

/** Restituisce l'etichetta leggibile di uno stato, usando "Nuova" come fallback. */
export const statusLabel = (status?: string): string =>
  status && status in statusLabels ? statusLabels[status as RequestStatus] : statusLabels[''];

/** Indica se una richiesta non può più ricevere nuovi utenti. */
export const isClosed = (row: Pick<RequestRecord, 'status'>): boolean =>
  closedStatuses.includes(row.status ?? '');

/** Traduce la colonna legacy `users` in una lista di identificativi Telegram. */
export const requesterIds = (users: string): string[] => users.split('&').filter(Boolean);

/** Ordina prima le richieste aperte e poi le più recenti, producendo il testo Telegram. */
export const formatRequestList = (rows: RequestRecord[], timeFormat: string): string => {
  const sorted = rows.toSorted((a, b) => {
    if (isClosed(a) !== isClosed(b)) {
      return isClosed(a) ? 1 : -1;
    }
    return moment(b.timestamp, timeFormat).valueOf() - moment(a.timestamp, timeFormat).valueOf();
  });

  return sorted
    .map(
      (row) =>
        `${statusLabel(row.status)} ${row.id} - ${moment(row.timestamp, timeFormat).fromNow()}`
    )
    .join('\n');
};
