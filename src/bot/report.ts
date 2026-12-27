import { extractImdbId, formatItalianImdbUrl } from '../domain/imdb-identity';
import { requesterIds, statusLabel } from '../domain/request';
import type { ContentIssue } from '../domain/tv-state';
import type { AccessStatus, AccessUser } from '../domain/user-access';
import { DAY_MS, periodDays, type Period, type ViewingSummary } from '../domain/viewing-stats';
import type { BotDatabase } from '../infrastructure/bot-database';
import { listTvState } from '../infrastructure/sql-tv-state';
import { SqlUserAccessStore } from '../infrastructure/sql-user-access';
import type { TableName } from '../infrastructure/stored-tables';
import { issueReasons } from './issue-card';
import { episodeNumbers } from './request-log-view';
import { people } from './statistics/words';

/** Le schede del report, nell'ordine in cui si leggono; per ogni colonna nome e larghezza. */
export const reportTabs = {
  Richieste: {
    Titolo: 260,
    Anno: 60,
    Tipo: 70,
    Stagione: 90,
    'Chiesta da': 220,
    'Chiesta il': 150,
    Stato: 160,
    IMDb: 320,
  },
  Utenti: {
    Nome: 220,
    Username: 180,
    Stato: 140,
    Richieste: 90,
    'Accesso chiesto il': 170,
    'Deciso il': 150,
  },
  Problemi: {
    Titolo: 260,
    Stagione: 90,
    Episodi: 130,
    Problema: 190,
    Nota: 320,
    'Segnalato da': 220,
    'Segnalato il': 150,
    Stato: 210,
  },
  Statistiche: {
    Voce: 230,
    'Ultimi 7 giorni': 250,
    'Ultimi 30 giorni': 250,
    'Ultimi 12 mesi': 250,
  },
};
export type ReportTab = keyof typeof reportTabs;
type Rows = (string | number)[][];

/** Le tabelle da cui nasce il report; le altre servono solo al bot. */
export const reportSources: TableName[] = ['requests', 'bot_users', 'content_issues'];

const accessLabels: Record<AccessStatus, string> = {
  approved: '✅ Abilitato',
  pending: '⏳ In attesa',
  denied: '🚫 Rifiutato',
  revoked: '🚫 Accesso tolto',
};
const issueLabels: Record<ContentIssue['status'], string> = {
  active: '📨 Da sistemare',
  paused: '⏸️ Ci vuole tempo',
  resolved: '✅ Sistemato',
  denied: '❌ Non si può sistemare',
};

const italianTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome',
  dateStyle: 'short',
  timeStyle: 'short',
});
/** Una data che non si legge resta com'è. */
const when = (value: string | number = ''): string => {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? String(value) : italianTime.format(time).replace(',', '');
};

/** Mai l'ID Telegram; chi non ha più usato il bot dopo l'importazione può non avere un nome. */
const personName = ({ name, username }: Pick<AccessUser, 'name' | 'username'>): string =>
  name ?? (username ? `@${username}` : 'Senza nome');

const statistics = (
  requests: Record<string, string>[],
  viewing: ViewingSummary | undefined,
  now: number
): Rows => {
  const periods = Object.keys(periodDays) as Period[];
  const recent = periods.map((period) =>
    requests.filter(({ timestamp }) => Date.parse(timestamp) > now - periodDays[period] * DAY_MS)
  );
  const rows: Rows = [
    ['Richieste ricevute', ...recent.map(({ length }) => length)],
    [
      'Di queste, completate',
      ...recent.map((items) => items.filter(({ status }) => status === 'completata').length),
    ],
  ];
  if (!viewing) {
    return rows;
  }
  const stats = periods.map((period) => viewing.periods[period]);
  const ranked = (label: string, key: 'topFilms' | 'topShows'): Rows =>
    [0, 1, 2, 3, 4].map((index) => [
      `${label}, ${index + 1}º`,
      ...stats.map(({ [key]: titles }) =>
        titles[index] ? `${titles[index].title} · ${people(titles[index].people)}` : ''
      ),
    ]);
  return [
    ...rows,
    ['Ore guardate, stima', ...stats.map(({ minutes }) => Math.round(minutes / 60))],
    ['Film visti', ...stats.map(({ films }) => films)],
    ['Episodi visti', ...stats.map(({ episodes }) => episodes)],
    ['Persone che hanno guardato', ...stats.map((period) => period.people.length)],
    ...ranked('Film più visti', 'topFilms'),
    ...ranked('Serie più viste', 'topShows'),
    ['Dati di Plex letti il', ...periods.map(() => when(viewing.readAt))],
  ];
};

/** Le righe di ogni scheda; richieste e problemi partono dai più recenti. */
export const reportRows = async (
  database: BotDatabase,
  viewing: ViewingSummary | undefined,
  now: number
): Promise<Record<ReportTab, Rows>> => {
  const requests = (await database.read('requests')).map(({ data }) => data);
  const users = await new SqlUserAccessStore(database).list();
  const names = new Map(users.map((user) => [user.id, personName(user)]));
  const nameList = (ids: string[]) => ids.map((id) => names.get(id) ?? 'Senza nome').join(', ');
  const asked = requests.flatMap((request) => requesterIds(request.users ?? ''));
  const issues = (await listTvState(database, 'content_issues')) as ContentIssue[];
  // Un problema non ha una data propria: la posizione è l'istante in cui la riga è nata, tranne
  // per quelle importate, che hanno solo un numero d'ordine.
  const born = (await database.read('content_issues')).map(({ position }) =>
    position > 1e15 ? when(position / 1000) : ''
  );
  return {
    Richieste: requests.toReversed().map((request) => {
      const imdb = extractImdbId(request.id ?? '');
      const series = request.season || request.content_type === 'series';
      return [
        request.title ?? '',
        request.year ?? '',
        series ? 'Serie' : request.content_type === 'movie' ? 'Film' : '',
        request.season ?? '',
        nameList(requesterIds(request.users ?? '')) || (request.madeby ?? ''),
        when(request.timestamp),
        statusLabel(request.status),
        imdb ? formatItalianImdbUrl(imdb) : (request.id ?? ''),
      ];
    }),
    Utenti: users.map((user) => [
      personName(user),
      user.username ? `@${user.username}` : '',
      accessLabels[user.status],
      asked.filter((id) => id === user.id).length,
      when(user.requestedAt),
      when(user.decidedAt),
    ]),
    Problemi: issues
      .map((issue, index) => [
        issue.title ?? formatItalianImdbUrl(issue.imdb),
        issue.season || '',
        issue.episodes.length ? episodeNumbers(issue.episodes) : '',
        issueReasons[issue.reason].label,
        issue.note,
        nameList(issue.users.map(({ user }) => user)),
        born[index],
        issueLabels[issue.status],
      ])
      .toReversed(),
    Statistiche: statistics(requests, viewing, now),
  };
};
