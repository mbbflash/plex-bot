import { runWithConcurrency } from '../domain/concurrency';
import { extractImdbId } from '../domain/imdb-identity';
import type { TitleCatalog } from '../domain/title-catalog';
import type { BotDatabase } from './bot-database';
import { SqlRequestStore } from './sql-request-store';

/** Con TMDB di riserva un titolo costa due chiamate; Cloudflare Free ne ammette 50 per esecuzione. */
const MAX_TITLES = 20;

/** Una stagione dice già che è una serie. */
const incomplete = async (database: BotDatabase) =>
  (await database.read('requests')).flatMap(({ id, data }) => {
    const imdb = extractImdbId(data.id ?? '');
    const missing = { title: !data.title?.trim(), type: !data.content_type && !data.season };
    return imdb && (missing.title || missing.type) ? [{ id, imdb, missing }] : [];
  });

export const hasMissingTitles = async (database: BotDatabase): Promise<boolean> =>
  (await incomplete(database)).length > 0;

/**
 * Le richieste importate dal bot precedente possono non avere titolo o tipo: si cercano e si
 * salvano, senza toccare altro. `true` se conviene continuare subito in un'altra esecuzione.
 * shortcut: un ID che nessuno riconosce si richiede a ogni giro; se diventano 20, segnarli.
 */
export const fillMissingTitles = async (
  database: BotDatabase,
  catalog: Pick<TitleCatalog, 'search'>
): Promise<boolean> => {
  const store = new SqlRequestStore(database);
  const rows = await incomplete(database);
  let filled = false;
  const jobs = [...new Set(rows.map(({ imdb }) => imdb))]
    .slice(0, MAX_TITLES)
    .map((imdb) => async () => {
      // Non `details`: vuole il tipo, che a queste righe spesso manca.
      const matches = await catalog.search(imdb);
      const match = matches?.find(({ ref }) => ref.imdb === imdb);
      const title = match?.title.trim();
      if (!title) {
        return;
      }
      for (const { id, missing } of rows.filter((row) => row.imdb === imdb)) {
        await store.updateRequest(
          { request_id: id },
          {
            ...(missing.title && { title }),
            ...(missing.type && { content_type: match?.ref.type }),
          }
        );
      }
      filled = true;
    });
  await runWithConcurrency(jobs, 5);
  return filled && (await hasMissingTitles(database));
};
