import moment from 'moment';
import config from '../config';

const { time_format } = config;

/** The minimal slice of a Telegram callback query needed to build a row. */
interface RequestSource {
  data?: string;
  from: { id: number; username?: string };
  message?: { date: number };
}

/** A request as stored in the spreadsheet (one row). */
export interface RequestRecord {
  id: string;
  madeby: string;
  users: string;
  timestamp: string;
  chat_id?: string;
  msg_id?: string;
  status?: string;
}

const rowBuilder = (d: RequestSource, logChannel: string): RequestRecord => {
  return {
    id: `imdb.com/title/${d.data}`,
    madeby: `${d.from.username}`,
    users: `${d.from.id}`,
    timestamp: moment.unix(d.message!.date).format(time_format),
    chat_id: logChannel,
  };
};

// Canonical request states and their labels.
// Empty status = new request.
const statusLabels: Record<string, string> = {
  '': '📨 Nuova',
  attesa: '⏸ In attesa',
  completata: '✅ Completata',
  declinata: '❌ Declinata',
};

const closedStatuses = ['completata', 'declinata'];

// Map a status value to its human-readable label.
const statusLabel = (status?: string): string => statusLabels[status || ''] || statusLabels[''];

// A request is closed when its final outcome has been recorded.
const isClosed = (row: Pick<RequestRecord, 'status'>): boolean =>
  closedStatuses.includes(row.status ?? '');

// Format a user's rows into the /richieste message body:
// open requests first, then closed, newest first within each group.
const formatRequestList = (rows: RequestRecord[]): string => {
  const sorted = rows.toSorted((a, b) => {
    if (isClosed(a) !== isClosed(b)) {
      return isClosed(a) ? 1 : -1;
    }
    return moment(b.timestamp, time_format).valueOf() - moment(a.timestamp, time_format).valueOf();
  });
  return sorted
    .map((r) => `${statusLabel(r.status)} ${r.id} - ${moment(r.timestamp, time_format).fromNow()}`)
    .join('\n');
};

export { rowBuilder, statusLabel, isClosed, formatRequestList };
