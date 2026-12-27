import { personalRequest } from '../../domain/episode-goals';
import { extractImdbId } from '../../domain/imdb-identity';
import { isClosed, type RequestRecord } from '../../domain/request';
import type { TitleRef } from '../../domain/title-catalog';
import type { ContentIssue, SeriesFollow } from '../../domain/tv-state';
import { singleLine } from '../../domain/user-text';
import { isIssueClosed, issueReasons } from '../issue-card';
import { askButton, type AskDependencies, type Asker } from './card';
import { activeFollows } from './follow';
import { cancelRequest, manySeasons } from './requests';
import { bold, type Piece } from './rich';
import { change, homeRow, say } from './screen';
import { ending } from './screens';

const MAX_RECENT = 5;
const MAX_TITLE = 60;
/** Caratteri per ogni parte: insieme, con le intestazioni, restano sotto i 4096 di un messaggio. */
const ROOM = { open: 2_000, closed: 1_400, followed: 400 };
/** Telegram accetta 100 pulsanti e uno serve per uscire; il limite di richieste aperte è più basso. */
const MAX_CANCELLABLE = 99;

const rowTitle = (row: RequestRecord): string =>
  row.title ?? (row.season === undefined ? 'Titolo non disponibile' : 'Serie senza titolo');

const label = (row: RequestRecord): string =>
  [rowTitle(row), row.season === undefined ? manySeasons(row) : `stagione ${row.season}`]
    .filter(Boolean)
    .join(', ');

const rowRef = (row: RequestRecord): TitleRef => ({
  type: row.content_type ?? (row.season === undefined ? 'movie' : 'series'),
  imdb: extractImdbId(row.id),
});

const newestFirst = (rows: RequestRecord[]): RequestRecord[] =>
  rows.toSorted((left, right) => right.timestamp.localeCompare(left.timestamp));

/** Una parte dell'elenco: le righe che ci stanno e, se serve, quante ne restano. */
const section = (title: string, rows: string[], room: number): Piece[][] => {
  if (!rows.length) {
    return [];
  }
  let used = 0;
  const shown = rows.filter((row) => (used += row.length + 1) <= room);
  const left = rows.length - shown.length;
  const more = left === 1 ? ['…e un’altra'] : left ? [`…e altre ${left}`] : [];
  return [[bold(title), `\n${[...shown, ...more].join('\n')}`]];
};

const requestLine = (icon: string, outcome: string) => (row: RequestRecord) =>
  `${icon} ${label({ ...row, title: row.title && singleLine(row.title, MAX_TITLE) })} · ${outcome}`;

/** Senza la nota: può contenere le parole di altre persone. */
const issueLine = ({ title, season, reason, status }: ContentIssue): string => {
  const { told, was } = issueReasons[reason];
  const [icon, outcome] = {
    active: ['🔧', told],
    paused: ['⏸️', `${told}, ci vuole tempo`],
    resolved: ['✅', `${was}, ora va bene`],
    denied: ['❌', `${told}, non si può sistemare`],
  }[status];
  const name = singleLine(title ?? '', MAX_TITLE) || 'Titolo non disponibile';
  return `${icon} ${name}${season ? `, stagione ${season}` : ''} · ${outcome}`;
};

/** Solo le segnalazioni a cui la persona ha partecipato, dall'ultima aperta. */
const userIssues = async (deps: AskDependencies, user: number): Promise<ContentIssue[]> =>
  ((await deps.store.listTvState?.('content_issues')) ?? [])
    .filter(
      (item): item is ContentIssue =>
        item.kind === 'issue' && item.users.some((person) => person.user === String(user))
    )
    .toReversed();

const userRows = async (deps: AskDependencies, user: number): Promise<RequestRecord[]> =>
  newestFirst(
    (await deps.store.getRowsByUser(user)).map((row) => personalRequest(row, String(user)))
  );

/** Di un titolo chiesto più volte resta l'esito più recente; ciò che è aperto si vede sempre. */
const latestOutcomes = (rows: RequestRecord[]): RequestRecord[] => {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (row.status === 'annullata') {
      return false;
    }
    const key = JSON.stringify([extractImdbId(row.id) ?? row.id, row.season, manySeasons(row)]);
    const first = !seen.has(key);
    seen.add(key);
    return first || !isClosed(row);
  });
};

const followedSeries = async (deps: AskDependencies, asker: Asker): Promise<SeriesFollow[]> => [
  ...new Map((await activeFollows(deps, asker.user.id)).map((item) => [item.imdb, item])).values(),
];

export const showMyRequests = async (deps: AskDependencies, asker: Asker): Promise<void> => {
  const rows = latestOutcomes(await userRows(deps, asker.user.id));
  const withStatus = (status: RequestRecord['status']) =>
    rows.filter((row) => (row.status ?? '') === status);
  const coming = withStatus('');
  const paused = withStatus('attesa');
  const followed = await followedSeries(deps, asker);
  const issues = await userIssues(deps, asker.user.id);
  const open = [
    ...coming.map(requestLine('⏳', 'in arrivo')),
    ...paused.map(requestLine('⏸️', 'per ora non si trova')),
    ...issues.filter((issue) => !isIssueClosed(issue)).map(issueLine),
  ];
  const closed = [
    ...withStatus('completata').slice(0, MAX_RECENT).map(requestLine('✅', 'è su Plex')),
    ...issues.filter(isIssueClosed).slice(0, MAX_RECENT).map(issueLine),
    ...withStatus('declinata').slice(0, MAX_RECENT).map(requestLine('❌', 'non si può aggiungere')),
  ];
  const series = followed.map(
    (item) => `🔔 ${singleLine(item.title ?? '', MAX_TITLE) || 'Serie senza titolo'}`
  );
  const parts = [
    ...section('Ancora in corso', open, ROOM.open),
    ...section('Finite', closed, ROOM.closed),
    ...section('Ti avviso dei nuovi episodi', series, ROOM.followed),
    ...(open.length ? [['Quando ci sono novità ti scrivo io.']] : []),
  ];
  await change(deps, asker, {
    pieces: parts.length
      ? parts.flatMap((part, index) => (index ? ['\n\n', ...part] : part))
      : ['Non hai ancora chiesto niente e non hai segnalato problemi.'],
    keyboard: [
      ...(coming.length + paused.length ? [[askButton('Annulla una richiesta', 'cancel')]] : []),
      ...(followed.length ? [[askButton('Non avvisarmi più', 'cancel', undefined, 'follow')]] : []),
      homeRow(),
    ],
  });
};

/** L'elenco da cui scegliere che cosa annullare o quali avvisi togliere. */
export const showCancellable = async (
  deps: AskDependencies,
  asker: Asker,
  what?: string
): Promise<void> => {
  if (what === 'follow') {
    const followed = await followedSeries(deps, asker);
    await change(deps, asker, {
      pieces: [bold('Per quale serie non vuoi più avvisi?')],
      keyboard: [
        ...followed.map((item) => [
          askButton(item.title ?? 'Serie senza titolo', 'unfollow', {
            type: 'series',
            imdb: item.imdb,
          }),
        ]),
        homeRow(),
      ],
    });
    return;
  }
  const open = (await userRows(deps, asker.user.id)).filter((row) => !isClosed(row));
  await change(deps, asker, {
    pieces: [bold(open.length ? 'Quale richiesta vuoi annullare?' : 'Non hai richieste aperte.')],
    keyboard: [
      ...open
        .slice(0, MAX_CANCELLABLE)
        .map((row) => [askButton(label(row), 'detail', rowRef(row), row.season)]),
      homeRow(),
    ],
  });
};

/** Annullare è l'unica cosa che non si rifà da sola: qui una conferma serve. */
export const confirmCancel = async (
  deps: AskDependencies,
  asker: Asker,
  ref: TitleRef,
  season?: number
): Promise<void> => {
  const row = (await userRows(deps, asker.user.id)).find(
    (item) => !isClosed(item) && extractImdbId(item.id) === ref.imdb && item.season === season
  );
  if (!row) {
    await showMyRequests(deps, asker);
    return;
  }
  await change(deps, asker, {
    pieces: [bold(label(row)), '\n\n', bold('Annullo questa richiesta?')],
    keyboard: [
      [askButton('Sì, annulla', 'undo', ref, season)],
      [askButton('No, tienila', 'requests')],
    ],
    yesNo: true,
  });
};

export const undoRequest = async (
  deps: AskDependencies,
  asker: Asker,
  imdb: string,
  season?: number
): Promise<void> => {
  const cancelled = await cancelRequest(deps, asker.user.id, { imdb, season });
  await say(
    deps,
    asker,
    cancelled
      ? ending('✅ Fatto!', ['Ho annullato la richiesta di ', bold(label(cancelled)), '.'])
      : ending('✅ Tutto a posto!', ['Questa richiesta era già chiusa.'])
  );
};
