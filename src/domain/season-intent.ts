import { randomUUID } from 'node:crypto';
import type { AvailabilityResult } from './plex-availability';
import { formatSeasonCoverage } from './plex-format';
import { seasonRequestKind, seasonState } from './series-overview';
import { validateCell, withRequestAction } from './request-actions';

export interface SeasonIntent {
  imdbId: string;
  season: number;
  kind: 'absent-season' | 'missing-episodes' | 'new-episodes' | 'unverified';
  missing: number[];
  after?: number;
  label: string;
  coverage: string;
  observedAt: string;
}
export interface SeasonContext {
  token: string;
  chatId: number;
  expiresAt: number;
  intent: SeasonIntent;
  /** Explicit consent applies only to this open instance. */
  requestId?: string;
  originToken?: string;
}
export interface AcceptedSeasonIntent {
  intent: SeasonIntent;
  users: string[];
}
export interface SeasonJoin {
  context: SeasonContext;
  coverage: string;
  observedAt: string;
}

export const seasonIntent = (
  imdbId: string,
  season: number,
  result: AvailabilityResult,
  now = new Date()
): SeasonIntent => {
  const state = seasonState(result, season);
  const kind =
    result.status === 'unknown' || state.kind === 'unnumbered'
      ? 'unverified'
      : state.kind === 'absent'
        ? 'absent-season'
        : state.missing.length
          ? 'missing-episodes'
          : 'new-episodes';
  return {
    imdbId,
    season,
    kind,
    missing: state.kind === 'present' ? state.missing : [],
    ...(state.kind === 'present' ? { after: state.latest } : {}),
    label: seasonRequestKind(result, season, now),
    coverage: formatSeasonCoverage(result, season),
    observedAt: now.toISOString(),
  };
};

export const seasonContext = (chatId: number, intent: SeasonIntent): SeasonContext => ({
  token: randomUUID(),
  chatId,
  intent,
  expiresAt: Date.now() + 24 * 60 * 60 * 1000,
});
export const seasonAction = (token: string): string => `season:${token}`;
export const seasonContextActions = (context: SeasonContext): string[] =>
  [...new Set([context.token, ...(context.originToken ? [context.originToken] : [])])].map(
    seasonAction
  );
export const withSeasonContextActions = (
  cell: string | undefined,
  context?: SeasonContext
): string =>
  (context ? seasonContextActions(context) : []).reduce(
    (history, action) => withRequestAction(history, action),
    cell ?? '[]'
  );

export const compareSeasonIntent = (
  intent: SeasonIntent,
  result: AvailabilityResult
): 'stable' | 'changed' | 'satisfied' => {
  if (result.status === 'unknown') {
    return 'stable';
  }
  const current = seasonIntent(intent.imdbId, intent.season, result);
  if (current.kind === 'unverified') {
    return 'stable';
  }
  if (intent.kind === 'missing-episodes') {
    const state = seasonState(result, intent.season);
    if (
      state.kind === 'present' &&
      intent.missing.every((episode) => episode <= state.latest && !state.missing.includes(episode))
    ) {
      return 'satisfied';
    }
  }
  return intent.kind === current.kind &&
    (intent.kind !== 'new-episodes' || intent.after === current.after) &&
    (intent.kind !== 'missing-episodes' ||
      JSON.stringify(intent.missing) === JSON.stringify(current.missing))
    ? 'stable'
    : 'changed';
};

const validIntent = (intent: SeasonIntent): boolean =>
  !!intent &&
  /^tt\d{1,10}$/.test(intent.imdbId) &&
  Number.isSafeInteger(intent.season) &&
  intent.season >= 0 &&
  ['absent-season', 'missing-episodes', 'new-episodes', 'unverified'].includes(intent.kind) &&
  Array.isArray(intent.missing) &&
  intent.missing.every((n) => Number.isSafeInteger(n) && n > 0) &&
  new Set(intent.missing).size === intent.missing.length &&
  (intent.kind !== 'missing-episodes' || intent.missing.length > 0) &&
  (intent.kind !== 'new-episodes' || (Number.isSafeInteger(intent.after) && intent.after! > 0)) &&
  typeof intent.label === 'string' &&
  typeof intent.coverage === 'string' &&
  Number.isFinite(Date.parse(intent.observedAt));

export const parseSeasonContext = (payload: string): SeasonContext => {
  const context = JSON.parse(payload) as SeasonContext;
  if (
    !context ||
    !/^[\da-f-]{36}$/.test(context.token) ||
    !Number.isSafeInteger(context.chatId) ||
    !Number.isFinite(context.expiresAt) ||
    !validIntent(context.intent) ||
    (context.requestId !== undefined && typeof context.requestId !== 'string') ||
    (context.originToken !== undefined && !/^[\da-f-]{36}$/.test(context.originToken))
  ) {
    throw new Error('Invalid season context');
  }
  return context;
};

export const acceptedSeasonIntents = (cell?: string): AcceptedSeasonIntent[] => {
  if (!cell) {
    return [];
  }
  const intents = JSON.parse(cell) as AcceptedSeasonIntent[];
  if (
    !Array.isArray(intents) ||
    intents.some(
      (item) =>
        !item ||
        !validIntent(item.intent) ||
        !Array.isArray(item.users) ||
        item.users.some((user) => typeof user !== 'string' || !/^\d+$/.test(user))
    )
  ) {
    throw new Error('Invalid accepted season intentions');
  }
  return intents;
};

const covers = (accepted: SeasonIntent, desired: SeasonIntent): boolean =>
  accepted.imdbId === desired.imdbId &&
  accepted.season === desired.season &&
  accepted.kind === desired.kind &&
  (desired.kind !== 'missing-episodes' ||
    desired.missing.every((n) => accepted.missing.includes(n))) &&
  (desired.kind !== 'new-episodes' || accepted.after! <= desired.after!);

export const seasonIntentCovered = (cell: string | undefined, intent: SeasonIntent): boolean =>
  acceptedSeasonIntents(cell).some((item) => covers(item.intent, intent));

export const mergeSeasonIntent = (
  cell: string | undefined,
  intent: SeasonIntent,
  userId: string
): string => {
  const intents = acceptedSeasonIntents(cell);
  const match = intents.find((item) => covers(item.intent, intent) && covers(intent, item.intent));
  if (match) {
    match.users = [...new Set([...match.users, userId])];
  } else {
    intents.push({ intent, users: [userId] });
  }
  return validateCell(JSON.stringify(intents));
};

export const seasonIntentLog = (cell: string): string =>
  acceptedSeasonIntents(cell)
    .map(
      (item) =>
        `${item.intent.label} · ${item.users.length} utent${item.users.length === 1 ? 'e' : 'i'}`
    )
    .join('\n');
