import { randomUUID } from 'node:crypto';
import { reportProblem } from '../../src/bot/ask/problems';
import { saveTvState } from '../../src/bot/tv-common';
import type { ContentIssue, SeriesFollow } from '../../src/domain/tv-state';
import { IMDB, range } from './present-series';
import type { tvHarness } from './tv-flow';

type Harness = ReturnType<typeof tvHarness>;

/** La stagione 3 seguita, con gli episodi 1-6 già su Plex. */
export const follow = async (h: Harness, changes: Partial<SeriesFollow> = {}) => {
  const state: SeriesFollow = {
    id: randomUUID(),
    kind: 'follow',
    user: '7',
    chat: 10,
    imdb: IMDB,
    season: 3,
    active: true,
    baselineKnown: true,
    seen: range(1, 6),
    nextCheck: Date.now(),
    events: [],
    ...changes,
  };
  await saveTvState(h.deps, 'series_follows', state);
  return state;
};
export const firstFollow = (h: Harness) =>
  [...h.states.get('series_follows')!.values()][0] as SeriesFollow;

/** Segnala l'audio della stagione 3, come dal menu dei problemi. */
export const report = (h: Harness, user = 7) =>
  reportProblem(
    h.deps,
    { user: { id: user, is_bot: false, first_name: 'User' }, chat: user },
    { ref: { type: 'series', imdb: IMDB }, title: 'Serie di prova' },
    'audio:3'
  );
export const firstIssue = (h: Harness) =>
  [...h.states.get('content_issues')!.values()][0] as ContentIssue;
