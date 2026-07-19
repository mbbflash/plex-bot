import { formatDistanceToNow, fromUnixTime, isValid, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';
import type { ContentType } from './content-type';
import { extractImdbId, formatItalianImdbUrl, formatLegacyRequestId } from './imdb-identity';

/** Stati persistiti nel foglio Google per ogni richiesta Plex. */
export type RequestStatus = '' | 'attesa' | 'completata' | 'declinata';

/** Rappresentazione indipendente da Telegram e Google Sheets di una richiesta. */
export interface RequestRecord {
  id: string;
  season?: number;
  madeby: string;
  users: string;
  timestamp: string;
  chat_id?: string;
  msg_id?: string;
  status?: RequestStatus;
  title?: string;
  year?: string;
  content_type?: ContentType;
  metadata_updated_at?: string;
  metadata_source?: 'imdb';
}

/** Dati minimi, già validati dall'handler, necessari per creare una richiesta. */
interface RequestSource {
  data: string;
  season?: number;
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
export const buildRequestRecord = (source: RequestSource, logChannel: string): RequestRecord => ({
  id: formatLegacyRequestId(source.data),
  ...(source.season === undefined ? {} : { season: source.season }),
  madeby: source.from.username,
  users: String(source.from.id),
  timestamp: fromUnixTime(source.message.date).toISOString(),
  chat_id: logChannel,
});

/** Converte gli input stagione supportati nella forma numerica persistita. */
export const parseSeason = (value: string): number | undefined => {
  const match = value.trim().match(/^(?:s|stagione\s*)?0*(\d+)$/i);
  if (!match) {
    return undefined;
  }
  const season = Number(match[1]);
  return Number.isSafeInteger(season) && season >= 0 ? season : undefined;
};

/** Normalizza i valori numerici o testuali restituiti da Google Sheets. */
export const normalizeSeason = (value: unknown): number | undefined => {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  }
  return typeof value === 'string' && value.trim() !== '' ? parseSeason(value) : undefined;
};

/** Confronta due celle stagione senza confondere celle vuote e valori malformati. */
export const sameSeason = (left: unknown, right: unknown): boolean => {
  const leftBlank = left === undefined || left === null || String(left).trim() === '';
  const rightBlank = right === undefined || right === null || String(right).trim() === '';
  if (leftBlank || rightBlank) {
    return leftBlank && rightBlank;
  }
  const normalizedLeft = normalizeSeason(left);
  const normalizedRight = normalizeSeason(right);
  return normalizedLeft !== undefined && normalizedLeft === normalizedRight;
};

/** Formatta una stagione come codice Plex, senza troncare numeri oltre due cifre. */
export const formatSeason = (season: number): string => `S${String(season).padStart(2, '0')}`;

/** Restituisce l'etichetta leggibile di uno stato, usando "Nuova" come fallback. */
export const statusLabel = (status?: string): string =>
  status && status in statusLabels ? statusLabels[status as RequestStatus] : statusLabels[''];

/** Indica se una richiesta non può più ricevere nuovi utenti. */
export const isClosed = (row: Pick<RequestRecord, 'status'>): boolean =>
  closedStatuses.includes(row.status ?? '');

/** Traduce la colonna legacy `users` in una lista di identificativi Telegram. */
export const requesterIds = (users: string): string[] => users.split('&').filter(Boolean);

const parseTimestamp = (timestamp: string): Date | undefined => {
  const parsed = parseISO(timestamp);
  return isValid(parsed) ? parsed : undefined;
};

const requestUrl = (id: string): string => {
  const imdbId = extractImdbId(id);
  return imdbId ? formatItalianImdbUrl(imdbId) : id;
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
    .map((row) => {
      const season = normalizeSeason(row.season);
      const scope = season === undefined ? '' : ` ${formatSeason(season)}`;
      return `${statusLabel(row.status)} ${requestUrl(row.id)}${scope} - ${formatRequestAge(row.timestamp)}`;
    })
    .join('\n');
};
