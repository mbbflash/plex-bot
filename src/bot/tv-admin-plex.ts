import { extractImdbId } from '../domain/imdb-identity';
import { plexCheckOptions } from '../domain/plex-availability';
import { episodeList, goalsFromCell } from '../domain/episode-goals';
import { seasonState } from '../domain/series-overview';
import { isClosed, type RequestRecord } from '../domain/request';
import type { ResolvedDependencies } from './types';
import { reconcileTvRequest, deliverGoalEvents } from './tv-progress';
import { openGoal, showAdminCard } from './tv-admin-view';

export const checkAdminPlex = async (deps: ResolvedDependencies, request: RequestRecord) => {
  const imdb = extractImdbId(request.id)!;
  const availability = await deps.plex.find(
    imdb,
    'series',
    plexCheckOptions(deps.metadata, imdb, 'series', { skipRecent: true, forceRefresh: true })
  );
  const state = seasonState(availability, request.season ?? 0);
  const coverage =
    availability.status === 'unknown'
      ? 'Controllo non disponibile: riprova oppure conferma manualmente con “Aggiunta tutta”.'
      : state.kind === 'present'
        ? episodeList(state.episodes)
        : state.kind === 'unnumbered'
          ? 'Stagione presente; numeri degli episodi non verificabili.'
          : 'Stagione non presente su Plex.';
  const update = { log_coverage: coverage, log_observed_at: new Date().toISOString() };
  await deps.store.updateRequest(request, update);
  const changed = await reconcileTvRequest(deps, { ...request, ...update }, availability);
  await deliverGoalEvents(deps, changed);
  if (isClosed(changed)) {
    return;
  }
  const goals = goalsFromCell(changed.episode_goals).filter(openGoal);
  const notes = ['Controllo Plex aggiornato.'];
  if (goals.some((goal) => goal.language === 'it')) {
    notes.push('L’audio italiano richiede la tua conferma con “Aggiunta tutta”.');
  }
  if (goals.some((goal) => goal.generic)) {
    notes.push(
      'La richiesta non specifica gli episodi: verifica la stagione e conferma con “Aggiunta tutta”.'
    );
  }
  await showAdminCard(deps, changed, notes.join('\n'));
};
