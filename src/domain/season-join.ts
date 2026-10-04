import { RequestRecord, requesterIds } from './request';
import { mergeSeasonIntent, seasonIntentCovered, SeasonJoin } from './season-intent';

export const seasonJoinUpdate = (
  current: RequestRecord,
  join: SeasonJoin,
  userId: number | string
): Partial<RequestRecord> => {
  const { context } = join;
  if (
    (context.requestId && context.requestId !== current.request_id) ||
    (!seasonIntentCovered(current.season_intents, context.intent) &&
      (!context.requestId || context.requestId !== current.request_id))
  ) {
    throw new Error('Explicit consent for this request instance required');
  }
  let cell = current.season_intents;
  if (!cell) {
    const generic = {
      ...context.intent,
      kind: 'unverified' as const,
      missing: [],
      after: undefined,
      label: 'Richiesta stagionale generica legacy',
      coverage: 'Osservazione originaria non disponibile',
      observedAt: Number.isFinite(Date.parse(current.timestamp))
        ? current.timestamp
        : new Date(0).toISOString(),
    };
    for (const user of requesterIds(current.users)) {
      cell = mergeSeasonIntent(cell, generic, user);
    }
  }
  return {
    season_intents: mergeSeasonIntent(cell, context.intent, String(userId)),
    log_coverage: join.coverage,
    log_observed_at: join.observedAt,
  };
};
