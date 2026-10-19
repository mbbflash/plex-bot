import { requesterIds, type RequestRecord } from '../domain/request';
import { formatLogMessage } from './log-message';
import { seasonIntentLog } from '../domain/season-intent';
import { goalsFromCell, episodeList, remainingEpisodes } from '../domain/episode-goals';

const goalLog = (request: RequestRecord): string | undefined => {
  if (!request.episode_goals) {
    return undefined;
  }
  const goals = goalsFromCell(request.episode_goals);
  const states = {
    active: 'da aggiungere',
    paused: 'in attesa',
    satisfied: 'disponibile',
    denied: 'rifiutata',
  };
  const lines = goals.slice(0, 6).map((goal, index) => {
    const scope = goal.generic
      ? 'stagione richiesta, episodi non specificati'
      : episodeList(goal.episodes);
    const remaining = episodeList(remainingEpisodes(goal));
    const pending =
      !goal.generic && remainingEpisodes(goal).length && ['active', 'paused'].includes(goal.status)
        ? ` · restano ${remaining.length <= 180 ? remaining : `${remainingEpisodes(goal).length} episodi`}`
        : '';
    return `Richiesta ${index + 1}: ${scope.length <= 180 ? scope : `${goal.episodes.length} episodi (dettagli nel pannello)`} · audio ${goal.language === 'it' ? 'italiano' : 'qualsiasi lingua'} · ${states[goal.status]}${pending}`;
  });
  if (goals.length > 6) {
    lines.push(`Altre ${goals.length - 6} richieste: apri il pannello delle singole richieste.`);
  }
  if (request.legacy_verification === 'pending') {
    lines.push('Richiesta precedente: disponibilità da confermare separatamente o con Aggiunto.');
  }
  return lines.join('\n');
};

export const storedLogText = (request: RequestRecord): string =>
  formatLogMessage(request, {
    users: requesterIds(request.users).length,
    goals: goalLog(request),
    kind: request.episode_goals
      ? `${
          goalsFromCell(request.episode_goals).every((goal) => goal.generic)
            ? 'Richiesta stagione, episodi non specificati'
            : goalsFromCell(request.episode_goals).some((goal) => goal.generic)
              ? 'Episodi richiesti e verifica della stagione'
              : 'Episodi richiesti'
        }${request.season_intents ? `; ${seasonIntentLog(request.season_intents)}` : ''}`
      : request.season_intents
        ? seasonIntentLog(request.season_intents)
        : request.season === undefined
          ? request.log_kind
          : 'Richiesta stagionale generica legacy',
    coverage: request.log_coverage
      ? `${request.log_coverage}${request.log_observed_at ? `\nOsservata il ${request.log_observed_at}` : ''}`
      : request.season === undefined
        ? undefined
        : 'Copertura osservata non disponibile',
  });
