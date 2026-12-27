import { personalRequest } from '../../domain/episode-goals';
import { extractImdbId } from '../../domain/imdb-identity';
import { isClosed, type RequestRecord } from '../../domain/request';
import type { TitleRef } from '../../domain/title-catalog';
import type { SeriesFollow } from '../../domain/tv-state';
import { askButton, type AskDependencies, type Asker } from './card';
import { activeFollows } from './follow';
import { cancelRequest, manySeasons } from './requests';
import { bold } from './rich';
import { change, homeRow, say } from './screen';
import { ending } from './screens';

const MAX_OPEN = 20;
const MAX_RECENT = 5;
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

const group = (title: string, rows: string[]): string[] =>
  rows.length ? [`${title}\n${rows.map((row) => `• ${row}`).join('\n')}`] : [];

const userRows = async (deps: AskDependencies, user: number): Promise<RequestRecord[]> =>
  newestFirst(
    (await deps.store.getRowsByUser(user)).map((row) => personalRequest(row, String(user)))
  );

const followedSeries = async (deps: AskDependencies, asker: Asker): Promise<SeriesFollow[]> => [
  ...new Map((await activeFollows(deps, asker.user.id)).map((item) => [item.imdb, item])).values(),
];

export const showMyRequests = async (deps: AskDependencies, asker: Asker): Promise<void> => {
  const rows = await userRows(deps, asker.user.id);
  const withStatus = (status: RequestRecord['status']) =>
    rows.filter((row) => (row.status ?? '') === status);
  const coming = withStatus('');
  const paused = withStatus('attesa');
  const followed = await followedSeries(deps, asker);
  const body = [
    ...group('In arrivo', coming.slice(0, MAX_OPEN).map(label)),
    ...group('In pausa, per ora non si trova', paused.slice(0, MAX_OPEN).map(label)),
    ...group('Arrivati da poco', withStatus('completata').slice(0, MAX_RECENT).map(label)),
    ...group('Non si possono aggiungere', withStatus('declinata').slice(0, MAX_RECENT).map(label)),
    ...group(
      'Ti avviso dei nuovi episodi',
      followed.map((item) => item.title ?? 'Serie senza titolo')
    ),
    ...(coming.length ? ['Quando arriva qualcosa ti scrivo io.'] : []),
  ].join('\n\n');
  await change(deps, asker, {
    pieces: [body || 'Non hai ancora chiesto niente.'],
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
