import type { InlineKeyboardButton } from 'grammy/types';
import { personalRequest } from '../../domain/episode-goals';
import { extractImdbId } from '../../domain/imdb-identity';
import type { RequestRecord } from '../../domain/request';
import type { TitleRef } from '../../domain/title-catalog';
import { askButton, showCard, type AskDependencies, type Asker } from './card';
import { activeFollows } from './follow';
import * as text from './texts';

const MAX_OPEN = 20;
const MAX_RECENT = 5;

const rowTitle = (row: RequestRecord): string =>
  row.title ?? (row.season === undefined ? 'Titolo non disponibile' : 'Serie senza titolo');

const label = (row: RequestRecord): string =>
  row.season === undefined ? rowTitle(row) : `${rowTitle(row)}, stagione ${row.season}`;

const rowRef = (row: RequestRecord): TitleRef => ({
  type: row.content_type ?? (row.season === undefined ? 'movie' : 'series'),
  imdb: extractImdbId(row.id),
});

const newestFirst = (rows: RequestRecord[]): RequestRecord[] =>
  rows.toSorted((left, right) => right.timestamp.localeCompare(left.timestamp));

const group = (title: string, rows: string[]): string[] =>
  rows.length ? [`${title}\n${rows.map((row) => `• ${row}`).join('\n')}`] : [];

const userRows = async (deps: AskDependencies, user: number): Promise<RequestRecord[]> =>
  newestFirst(
    (await deps.store.getRowsByUser(user)).map((row) => personalRequest(row, String(user)))
  );

export const showMyRequests = async (deps: AskDependencies, asker: Asker): Promise<void> => {
  const rows = await userRows(deps, asker.user.id);
  const follows = deps.store.listTvState ? await activeFollows(deps, asker.user.id) : [];
  const withStatus = (status: RequestRecord['status']) =>
    rows.filter((row) => (row.status ?? '') === status);
  const coming = withStatus('');
  const paused = withStatus('attesa');
  const followed = [...new Map(follows.map((item) => [item.imdb, item])).values()];
  const body = [
    ...group('In arrivo', coming.slice(0, MAX_OPEN).map(label)),
    ...group('In pausa, per ora non si trova', paused.slice(0, MAX_OPEN).map(label)),
    ...group('Arrivati da poco', withStatus('completata').slice(0, MAX_RECENT).map(label)),
    ...group('Non si possono aggiungere', withStatus('declinata').slice(0, MAX_RECENT).map(label)),
    ...group(
      'Ti avviso dei nuovi episodi',
      followed.map((item) => item.title ?? 'Serie senza titolo')
    ),
  ].join('\n\n');
  const keyboard: InlineKeyboardButton[][] = [
    ...[...coming, ...paused]
      .slice(0, MAX_OPEN)
      .map((row) => [askButton(label(row), 'detail', rowRef(row), row.season)]),
    ...followed.map((item) => [
      askButton(
        `Stop avvisi per ${item.title ?? 'la serie'}`,
        'unfollow',
        { type: 'series', imdb: item.imdb },
        'list'
      ),
    ]),
  ];
  await showCard(deps, asker, {
    body: body || 'Non hai ancora chiesto niente. Scrivimi un titolo e ci penso io.',
    keyboard,
  });
};

export const showMyRequest = async (
  deps: AskDependencies,
  asker: Asker,
  ref: TitleRef,
  season?: number
): Promise<void> => {
  const row = (await userRows(deps, asker.user.id)).find(
    (item) =>
      extractImdbId(item.id) === ref.imdb &&
      item.season === season &&
      ['', 'attesa'].includes(item.status ?? '')
  );
  if (!row) {
    await showMyRequests(deps, asker);
    return;
  }
  const scope = season === undefined ? '' : `Stagione ${season}. `;
  await showCard(deps, asker, {
    title: rowTitle(row),
    imdb: ref.imdb,
    body: `${scope}${
      row.status === 'attesa'
        ? 'È in pausa perché per ora non si trova. Resta in lista e ti scrivo io se arriva.'
        : `L’ho chiesto a Matteo. ${text.promise}`
    }`,
    keyboard: [
      [askButton('Annulla la richiesta', 'undo', ref, season)],
      [askButton('Indietro', 'requests')],
    ],
  });
};
