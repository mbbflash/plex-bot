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

export const seasonIntentLog = (cell: string): string =>
  acceptedSeasonIntents(cell)
    .map(
      (item) =>
        `${item.intent.label} · ${item.users.length} utent${item.users.length === 1 ? 'e' : 'i'}`
    )
    .join('\n');
