import type { MessageEntity } from 'grammy/types';
import { validEpisodes, assertEpisodeGoals, type EpisodeGoal } from './episode-goals';
import { validateCell, requestActions } from './request-actions';

/** Spazio della nota comune: ogni persona ne usa solo una parte. */
export const MAX_NOTE = 2_000;

export type TvTable = 'series_request_batches' | 'series_follows' | 'content_issues';
export type IssueReason = 'audio' | 'subtitles' | 'file' | 'quality' | 'other';
export interface TvContext {
  version: 2;
  id: string;
  kind: 'context';
  user: string;
  chat: number;
  imdb: string;
  season: number;
  expiresAt: number;
  mode:
    | 'request'
    | 'follow'
    | 'issue'
    | 'episodes'
    | 'season-input'
    | 'issue-input'
    | 'admin-attest'
    | 'whole-generic';
  requestId?: string;
  adminMessageId?: number;
  goalIndex?: number;
  adminAction?: 'all' | 'partial' | 'legacy';
  adminScope?: string;
  selectedEpisodes?: number[];
  adminActions?: string;
  goals: { season: number; goal: EpisodeGoal }[];
  issueReason?: IssueReason;
  note?: string;
  done: number[];
  consumed?: boolean;
  notice?: string;
}
export interface TvNotification {
  id: string;
  chat: number;
  /** La persona a cui è destinato, quando si sa. */
  user?: string;
  text: string;
  /** Grassetti del testo; assenti negli avvisi salvati prima. */
  entities?: MessageEntity[];
  attempts: number;
  retryAt: number;
  delivered: boolean;
  failed?: boolean;
  completion?: boolean;
  parseMode?: 'MarkdownV2';
  /** ID IMDb di cui mostrare l'anteprima; un avviso senza non ne mostra. */
  imdb?: string;
  /** Pulsanti del percorso semplificato, al posto dell'invito a una nuova richiesta. */
  buttons?: { text: string; callback_data?: string; url?: string }[];
}
export interface SeriesFollow {
  id: string;
  kind: 'follow';
  user: string;
  chat: number;
  imdb: string;
  season: number;
  active: boolean;
  baselineKnown?: boolean;
  seen: number[];
  nextCheck: number;
  title?: string;
  events: TvNotification[];
}
export interface ContentIssue {
  id: string;
  kind: 'issue';
  imdb: string;
  season: number;
  episodes: number[];
  reason: IssueReason;
  note: string;
  /** `noted` conta i caratteri aggiunti alla nota comune da ogni persona. */
  users: { user: string; chat: number; noted?: number }[];
  status: 'active' | 'paused' | 'resolved' | 'denied';
  log?: { chat: number; message: number };
  events: TvNotification[];
  actions: string[];
  deliveryAttempts?: number;
  retryAt?: number;
  deliveryFailed?: boolean;
  title?: string;
  /** Un film non ha stagione né episodi: `season` vale 0 e non va mostrata. */
  movie?: boolean;
}
export interface TvCursor {
  id: 'cursor';
  kind: 'cursor';
  after: string;
}
export type TvState = TvContext | SeriesFollow | ContentIssue | TvCursor;

export const validNotifications = (events: unknown): events is TvNotification[] =>
  Array.isArray(events) &&
  events.every(
    (event) =>
      event &&
      typeof event.id === 'string' &&
      Number.isSafeInteger(event.chat) &&
      (event.user === undefined || /^\d+$/.test(event.user)) &&
      typeof event.text === 'string' &&
      event.text.length <= 4096 &&
      (event.entities === undefined || Array.isArray(event.entities)) &&
      Number.isSafeInteger(event.attempts) &&
      event.attempts >= 0 &&
      event.attempts <= 5 &&
      Number.isFinite(event.retryAt) &&
      typeof event.delivered === 'boolean' &&
      (event.failed === undefined || typeof event.failed === 'boolean') &&
      (event.imdb === undefined || /^tt\d{1,10}$/.test(event.imdb)) &&
      (event.parseMode === undefined || event.parseMode === 'MarkdownV2')
  ) &&
  new Set(events.map((event) => event.id)).size === events.length;

const validContextGoals = (context: TvContext): boolean => {
  const seasons = context.goals.map((item) => item?.season);
  if (
    new Set(seasons).size !== seasons.length ||
    seasons.some((n) => !Number.isSafeInteger(n) || n < 0) ||
    context.done.some((n) => !seasons.includes(n)) ||
    new Set(context.done).size !== context.done.length
  ) {
    return false;
  }
  assertEpisodeGoals(context.goals.map((item) => item?.goal));
  return (
    context.goals.reduce((sum, item) => sum + item.goal.episodes.length, 0) <= 200 &&
    context.goals.every(
      (item) =>
        context.mode === 'admin-attest' ||
        (item.goal.user === context.user && item.goal.chat === context.chat)
    )
  );
};

const validAdminContext = (item: TvContext): boolean => {
  if (item.adminActions !== undefined) {
    requestActions(item.adminActions);
  }
  if (item.adminAction === undefined) {
    return true;
  }
  return (
    item.mode === 'admin-attest' &&
    ['all', 'partial', 'legacy'].includes(item.adminAction) &&
    /^[a-f0-9]{64}$/.test(item.adminScope ?? '') &&
    typeof item.requestId === 'string' &&
    Number.isSafeInteger(item.adminMessageId) &&
    validEpisodes(item.selectedEpisodes) &&
    (item.adminAction !== 'partial' ||
      (item.goals.length === 1 &&
        Number.isSafeInteger(item.goalIndex) &&
        item.selectedEpisodes.every((n) => item.goals[0].goal.episodes.includes(n))))
  );
};

export const validateTvState = (item: TvState): TvState => {
  if (
    !item ||
    typeof item.id !== 'string' ||
    !['context', 'follow', 'issue', 'cursor'].includes(item.kind)
  ) {
    throw new Error('Invalid TV state');
  }
  if (item.kind === 'cursor') {
    if (item.id !== 'cursor' || typeof item.after !== 'string') {
      throw new Error('Invalid cursor');
    }
    return item;
  }
  if (!/^tt\d{1,10}$/.test(item.imdb) || !Number.isSafeInteger(item.season) || item.season < 0) {
    throw new Error('Invalid TV identity');
  }
  if (item.kind === 'context') {
    if (
      item.version !== 2 ||
      !/^\d+$/.test(item.user) ||
      !Number.isSafeInteger(item.chat) ||
      !Number.isFinite(item.expiresAt) ||
      !Array.isArray(item.goals) ||
      item.goals.length > 20 ||
      !Array.isArray(item.done) ||
      !validContextGoals(item) ||
      !validAdminContext(item) ||
      (item.consumed !== undefined && typeof item.consumed !== 'boolean') ||
      ![
        'request',
        'follow',
        'issue',
        'episodes',
        'season-input',
        'issue-input',
        'admin-attest',
        'whole-generic',
      ].includes(item.mode)
    ) {
      throw new Error('Invalid TV context');
    }
  } else if (item.kind === 'follow') {
    if (
      !/^\d+$/.test(item.user) ||
      !Number.isSafeInteger(item.chat) ||
      !validEpisodes(item.seen, 10_000) ||
      typeof item.active !== 'boolean' ||
      !validNotifications(item.events) ||
      (item.baselineKnown !== undefined && typeof item.baselineKnown !== 'boolean') ||
      !Number.isFinite(item.nextCheck)
    ) {
      throw new Error('Invalid follow');
    }
  } else if (
    !validEpisodes(item.episodes) ||
    !Array.isArray(item.users) ||
    !item.users.length ||
    item.users.some(
      (user) => !user || !/^\d+$/.test(user.user) || !Number.isSafeInteger(user.chat)
    ) ||
    new Set(item.users.map((user) => user.user)).size !== item.users.length ||
    !['active', 'paused', 'resolved', 'denied'].includes(item.status) ||
    !validNotifications(item.events) ||
    !['audio', 'subtitles', 'file', 'quality', 'other'].includes(item.reason) ||
    typeof item.note !== 'string' ||
    item.note.length > MAX_NOTE ||
    !Array.isArray(item.actions) ||
    item.actions.some((action) => typeof action !== 'string') ||
    (item.log !== undefined &&
      (!Number.isSafeInteger(item.log.chat) || !Number.isSafeInteger(item.log.message)))
  ) {
    throw new Error('Invalid content issue');
  }
  return item;
};

export const parseTvState = (payload: string): TvState =>
  validateTvState(JSON.parse(validateCell(payload)) as TvState);
