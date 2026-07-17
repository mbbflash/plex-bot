import moment from 'moment';

export type RequestStatus = '' | 'attesa' | 'completata' | 'declinata';

export interface RequestRecord {
  id: string;
  madeby: string;
  users: string;
  timestamp: string;
  chat_id?: string;
  msg_id?: string;
  status?: RequestStatus;
}

interface RequestSource {
  data?: string;
  from: { id: number; username?: string };
  message?: { date: number };
}

const statusLabels: Record<RequestStatus, string> = {
  '': '📨 Nuova',
  attesa: '⏸ In attesa',
  completata: '✅ Completata',
  declinata: '❌ Declinata',
};

const closedStatuses: RequestStatus[] = ['completata', 'declinata'];

export const rowBuilder = (
  source: RequestSource,
  logChannel: string,
  timeFormat: string
): RequestRecord => ({
  id: `imdb.com/title/${source.data}`,
  madeby: `${source.from.username}`,
  users: `${source.from.id}`,
  timestamp: moment.unix(source.message!.date).format(timeFormat),
  chat_id: logChannel,
});

export const statusLabel = (status?: string): string =>
  status && status in statusLabels ? statusLabels[status as RequestStatus] : statusLabels[''];

export const isClosed = (row: Pick<RequestRecord, 'status'>): boolean =>
  closedStatuses.includes(row.status ?? '');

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
