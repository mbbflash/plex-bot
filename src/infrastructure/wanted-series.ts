import { extractImdbId } from '../domain/imdb-identity';
import { isClosed, type RequestRecord } from '../domain/request';
import { parseTvState } from '../domain/tv-state';
import type { BotDatabase } from './bot-database';

const followed = (payload: string): string | undefined => {
  try {
    const state = parseTvState(payload);
    return state.kind === 'follow' && state.active ? state.imdb : undefined;
  } catch {
    // Una riga illeggibile non deve fermare le altre.
    return undefined;
  }
};

/** Le serie con una richiesta aperta o seguite da qualcuno; solo i titoli, mai le persone. */
export const wantedSeries = async (database: BotDatabase): Promise<string[]> => {
  const requests = (await database.read('requests'))
    .filter(
      ({ data }) =>
        data.content_type !== 'movie' &&
        !isClosed({ status: (data.status ?? '') as RequestRecord['status'] })
    )
    .map(({ data }) => extractImdbId(data.id ?? ''));
  const follows = (await database.read('series_follows')).map(({ data }) => followed(data.payload));
  return [...new Set([...requests, ...follows])].filter((imdb) => imdb !== undefined);
};
