import { extractImdbId } from '../domain/imdb-identity';
import type { BotDatabase } from './bot-database';

/** I titoli chiesti al bot, senza dire da chi; quelli rifiutati o annullati non contano. */
export const requestedTitles = async (database: BotDatabase): Promise<Set<string>> => {
  const rows = await database.read('requests');
  return new Set(
    rows
      .filter(({ data }) => !['declinata', 'annullata'].includes(data.status))
      .flatMap(({ data }) => extractImdbId(data.id ?? '') ?? [])
  );
};
