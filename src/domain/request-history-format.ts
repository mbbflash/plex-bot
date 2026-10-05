import { extractImdbId, formatItalianImdbUrl } from './imdb-identity';
import { formatSeason } from './episode-code';
import { deliveryPending } from './request-delivery';
import { formatRequestAge, normalizeSeason, statusLabel } from './request';
import { goalsFromCell, episodeList, remainingEpisodes } from './episode-goals';
import {
  REQUEST_HISTORY_PAGE_SIZE,
  RequestHistoryFilter,
  RequestHistoryPage,
} from './request-history';

const TELEGRAM_TEXT_LIMIT = 4_096;
const TITLE_LIMIT = 180;
const URL_FALLBACK_LIMIT = 200;

const headers: Record<RequestHistoryFilter, string> = {
  active: '📋 Le tue richieste attive',
  completed: '✅ Le tue richieste completate',
  all: '📚 Tutte le tue richieste',
};

const emptyFilters: Record<RequestHistoryFilter, string> = {
  active: 'Non ci sono richieste attive.',
  completed: 'Non ci sono ancora richieste completate.',
  all: 'Non hai ancora nessuna richiesta.',
};

const truncate = (value: string, limit: number): string =>
  value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;

const requestUrl = (value: string): string => {
  const imdbId = extractImdbId(value);
  return imdbId ? formatItalianImdbUrl(imdbId) : truncate(value, URL_FALLBACK_LIMIT);
};

const titleLine = (title?: string, year?: string): string | undefined => {
  const normalizedTitle = title?.trim();
  if (!normalizedTitle) {
    return undefined;
  }
  const normalizedYear = /^\d{4}$/.test(year ?? '') ? ` (${year})` : '';
  return truncate(`${normalizedTitle}${normalizedYear}`, TITLE_LIMIT);
};

export const formatRequestHistoryPage = (page: RequestHistoryPage): string => {
  if (page.counts.all === 0) {
    return '📋 Le tue richieste\n\nNon hai ancora nessuna richiesta.';
  }
  const header = headers[page.filter];
  if (page.rows.length === 0) {
    return `${header}\n\n${emptyFilters[page.filter]}`;
  }
  const offset = page.pageIndex * REQUEST_HISTORY_PAGE_SIZE;
  const items = page.rows.map((row, index) => {
    const season = normalizeSeason(row.season);
    const scope = season === undefined ? '' : ` · ${formatSeason(season)}`;
    const summary = `${offset + index + 1}. ${statusLabel(row.status)}${scope} · ${formatRequestAge(row.timestamp)}`;
    const delivery =
      deliveryPending(row) && row.delivery_status
        ? row.delivery_status === 'failed'
          ? row.episode_goals
            ? 'Inoltro non riuscito: serve verifica amministrativa.'
            : 'Inoltro non riuscito: riprova la conferma.'
          : 'Inoltro in attesa.'
        : undefined;
    const goals = row.episode_goals
      ? goalsFromCell(row.episode_goals)
          .map(
            (goal) =>
              `${episodeList(goal.episodes)} · ${
                goal.status === 'satisfied'
                  ? 'disponibile'
                  : goal.satisfied.length
                    ? `parzialmente disponibile; restano ${episodeList(remainingEpisodes(goal))}`
                    : `restano ${episodeList(remainingEpisodes(goal))}`
              } · audio ${goal.language === 'it' ? (goal.status === 'satisfied' ? 'italiano verificato' : 'italiano richiesto') : 'qualsiasi'}`
          )
          .join('\n')
      : undefined;
    const aggregate =
      row.episode_goals && row.aggregate_status !== row.status
        ? `Pratica aggregata: ${statusLabel(row.aggregate_status)}`
        : undefined;
    return [summary, delivery, titleLine(row.title, row.year), goals, aggregate, requestUrl(row.id)]
      .filter(Boolean)
      .join('\n');
  });
  return truncate(`${header}\n\n${items.join('\n\n')}`, TELEGRAM_TEXT_LIMIT);
};
