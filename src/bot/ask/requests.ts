import type { User } from 'grammy/types';
import type { AvailableLocalizedContentMetadata } from '../../domain/content-metadata';
import { goalsCell, goalsFromCell, newGoal, remainingEpisodes } from '../../domain/episode-goals';
import { extractImdbId } from '../../domain/imdb-identity';
import type { AvailabilityResult } from '../../domain/plex-availability';
import {
  buildRequestRecord,
  isClosed,
  requesterIds,
  sameSeason,
  type RequestRecord,
} from '../../domain/request';
import { accessProfile } from '../../domain/user-access';
import { withRequestAction } from '../../domain/request-actions';
import { metadataToRequestUpdate } from '../../domain/request-metadata';
import { tryDeliverRequestLog } from '../request-log-delivery';
import { createTvContext } from '../tv-common';
import { aggregateGoalStatus } from '../tv-progress';
import { refreshRequestPanel } from '../tv-progress-log';
import { registerTvGoal } from '../tv-request';
import { assertCanRequest } from '../user-limits';
import type { AskDependencies, Asker, KnownTitle } from './card';
import { capital, seasons } from './texts';

/** Chi non ha uno username resta riconoscibile da nome e ID, senza doverne creare uno. */
export const askerName = (user: User): string =>
  user.username ?? `${accessProfile(user).name ?? 'Senza nome'} (ID ${user.id})`;

const metadataOf = (known: KnownTitle): AvailableLocalizedContentMetadata => ({
  status: 'available',
  title: known.title,
  ...(known.year ? { year: known.year } : {}),
  contentType: known.ref.type,
  acquiredAt: new Date().toISOString(),
});

/** Per chi gestisce: nessuno ha potuto controllare se il titolo c'è già. */
export const PLEX_UNKNOWN = 'Plex non rispondeva, da controllare';

/** "stagioni 4 e 5": più stagioni chieste insieme stanno in una riga sola, che le descrive così. */
export const manySeasons = (row: RequestRecord): string | undefined =>
  /^Stagioni [\d ,edall]+$/.exec(row.log_kind ?? '')?.[0].toLowerCase();

/** Le stagioni di una riga che ne chiede solo alcune; `undefined` se le chiede tutte. */
const someSeasons = (kind = ''): number[] | undefined => {
  if (!/^Stagion[ei] [\d ,edall]+$/.test(kind)) {
    return undefined;
  }
  const numbers = (kind.match(/\d+/g) ?? []).map(Number);
  const [from, to] = numbers;
  return kind.includes('dalla')
    ? Array.from({ length: to - from + 1 }, (_, index) => from + index)
    : numbers;
};

export const seasonsKind = (numbers: number[]): string =>
  capital(seasons(numbers).replace(/^l(?:e|a) /, ''));

/** La riga è condivisa: se chi si aggiunge vuole altre stagioni, deve chiederle anche a Matteo. */
const widerKind = ({ log_kind: saved }: RequestRecord, kind?: string): string | undefined => {
  const before = someSeasons(saved);
  if (!before || !kind) {
    return undefined;
  }
  const wanted = someSeasons(kind);
  if (!wanted) {
    return kind;
  }
  const all = [...new Set([...before, ...wanted])].toSorted((a, b) => a - b);
  return all.length > before.length ? seasonsKind(all) : undefined;
};

/** Vero se la riga chiede quella stagione, in tutto o in parte. */
export const asksSeason = (row: RequestRecord, season: number): boolean =>
  row.season === undefined
    ? (someSeasons(row.log_kind)?.includes(season) ?? true)
    : row.season === season;

/** Vero se la persona aspetta già proprio questi episodi; vuoto vuol dire episodi non precisati. */
export const asksEpisodes = (
  row: RequestRecord,
  user: number,
  { season, episodes }: Pick<SeasonOrder, 'season' | 'episodes'>
): boolean => {
  if (!asksSeason(row, season)) {
    return false;
  }
  const own = goalsFromCell(row.episode_goals).filter((goal) => goal.user === String(user));
  if (row.season === undefined || !own.length) {
    return true;
  }
  const open = own.filter(({ status }) => status === 'active' || status === 'paused');
  const awaited = open.flatMap(remainingEpisodes);
  return (
    open.some(({ generic }) => generic) ||
    (episodes.length > 0 && episodes.every((episode) => awaited.includes(episode)))
  );
};

/** Richieste ancora aperte di una persona per un titolo. */
export const openRequests = async (
  deps: AskDependencies,
  user: number,
  imdb: string
): Promise<RequestRecord[]> =>
  (await deps.store.getRowsByUser(user)).filter(
    (row) => !isClosed(row) && extractImdbId(row.id) === imdb
  );

/** Registra un film o una serie intera: una sola riga e un solo messaggio per Matteo. */
export const requestWhole = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  options: { kind?: string } = {}
): Promise<void> => {
  // Un tocco riconsegnato da Telegram dopo la chiusura della richiesta è già stato servito.
  const action = asker.query?.id;
  if (action && (await deps.store.getRow({ action_id: action }))) {
    return;
  }
  const existing = await deps.store.getRow({ id: known.ref.imdb });
  if (existing) {
    const member = requesterIds(existing.users).includes(String(asker.user.id));
    const kind = widerKind(existing, options.kind);
    if (member && !kind) {
      return;
    }
    if (!member) {
      await assertCanRequest(deps, asker.user.id);
    }
    if (kind) {
      await deps.store.updateRequest(existing, { log_kind: kind, delivery_status: 'pending' });
    }
    const joined = await deps.store.addUser(existing, asker.user.id, action);
    // Con altre stagioni la scheda è nuova: cambiare quella vecchia non avviserebbe nessuno.
    await tryDeliverRequestLog(joined, deps, { explicit: true, replace: !!kind });
    return;
  }
  await assertCanRequest(deps, asker.user.id);
  const request: RequestRecord = {
    ...buildRequestRecord(
      {
        data: known.ref.imdb,
        from: { id: asker.user.id, username: askerName(asker.user) },
        message: { date: Math.floor(Date.now() / 1000) },
      },
      deps.logChannel
    ),
    ...metadataToRequestUpdate(metadataOf(known)),
    action_ids: withRequestAction(undefined, action),
    delivery_status: 'pending',
    delivery_attempts: 0,
    log_kind: options.kind,
  };
  await deps.store.saveRequest(request);
  await tryDeliverRequestLog(request, deps, { explicit: true });
};

export interface SeasonOrder {
  season: number;
  /** Vuoto quando non si sa quali episodi siano usciti. */
  episodes: number[];
  availability: AvailabilityResult;
}

const MAX_GOAL_EPISODES = 200;

export const requestSeason = async (
  deps: AskDependencies,
  asker: Asker,
  known: KnownTitle,
  order: SeasonOrder
): Promise<void> => {
  const episodes = order.episodes.length > MAX_GOAL_EPISODES ? [] : order.episodes;
  const context = {
    ...createTvContext(asker.user.id, {
      chat: asker.chat,
      imdb: known.ref.imdb,
      season: order.season,
    }),
    // Lo stesso tocco ricevuto due volte non deve creare una seconda richiesta.
    id: asker.query!.id,
  };
  const request = await registerTvGoal(
    { ...deps, metadata: { find: async () => metadataOf(known) } },
    {
      context,
      season: order.season,
      goal: newGoal({
        user: String(asker.user.id),
        chat: asker.chat,
        episodes,
        generic: !episodes.length,
        language: 'it',
        source: 'catalog',
        observedAt: new Date().toISOString(),
      }),
      availability: order.availability,
      username: askerName(asker.user),
    }
  );
  if (request) {
    await tryDeliverRequestLog(request, deps, { explicit: true });
  }
};

/**
 * Toglie la persona dalla richiesta; se era l'unica, la richiesta si chiude come annullata.
 * `undefined` se non c'era più nulla da annullare.
 */
export const cancelRequest = async (
  deps: AskDependencies,
  user: number,
  target: { imdb: string; season?: number }
): Promise<RequestRecord | undefined> => {
  const request = (await openRequests(deps, user, target.imdb)).find((row) =>
    sameSeason(row.season, target.season)
  );
  if (!request) {
    return undefined;
  }
  const users = requesterIds(request.users).filter((id) => id !== String(user));
  const update: Partial<RequestRecord> = {
    delivery_status: 'pending',
    delivery_attempts: 0,
    delivery_next_retry_at: '',
  };
  if (users.length) {
    const goals = goalsFromCell(request.episode_goals).filter((goal) => goal.user !== String(user));
    Object.assign(update, {
      users: users.join('&'),
      ...(request.episode_goals ? { episode_goals: goals.length ? goalsCell(goals) : '' } : {}),
      ...(goals.length ? { status: aggregateGoalStatus(request, goals) } : {}),
    });
  } else {
    update.status = 'annullata';
  }
  await deps.store.updateRequest(request, update);
  const changed = { ...request, ...update };
  await (isClosed(changed)
    ? refreshRequestPanel(deps, changed)
    : tryDeliverRequestLog(changed, deps, { explicit: true }));
  return request;
};
