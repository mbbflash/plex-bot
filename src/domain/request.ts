import { formatDistanceToNow, fromUnixTime, isValid, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';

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

export const rowBuilder = (source: RequestSource, logChannel: string): RequestRecord => ({
  id: `imdb.com/title/${source.data}`,
  madeby: `${source.from.username}`,
  users: `${source.from.id}`,
  timestamp: fromUnixTime(source.message!.date).toISOString(),
  chat_id: logChannel,
});

export const statusLabel = (status?: string): string =>
  status && status in statusLabels ? statusLabels[status as RequestStatus] : statusLabels[''];

export const isClosed = (row: Pick<RequestRecord, 'status'>): boolean =>
  closedStatuses.includes(row.status ?? '');

const parseTimestamp = (timestamp: string): Date | undefined => {
  const parsed = parseISO(timestamp);
  return isValid(parsed) ? parsed : undefined;
};

export const formatRequestAge = (timestamp: string): string => {
  const parsed = parseTimestamp(timestamp);
  return parsed
    ? formatDistanceToNow(parsed, { addSuffix: true, locale: it })
    : 'data non disponibile';
};

export const formatRequestList = (rows: RequestRecord[]): string => {
  const sorted = rows.toSorted((a, b) => {
    if (isClosed(a) !== isClosed(b)) {
      return isClosed(a) ? 1 : -1;
    }
    const aTimestamp = parseTimestamp(a.timestamp)?.getTime();
    const bTimestamp = parseTimestamp(b.timestamp)?.getTime();
    if (aTimestamp === undefined) {
      return bTimestamp === undefined ? 0 : 1;
    }
    if (bTimestamp === undefined) {
      return -1;
    }
    return bTimestamp - aTimestamp;
  });

  return sorted
    .map((row) => `${statusLabel(row.status)} ${row.id} - ${formatRequestAge(row.timestamp)}`)
    .join('\n');
};
