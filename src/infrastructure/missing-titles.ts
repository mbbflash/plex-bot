import { runWithConcurrency } from '../domain/concurrency';
import { extractImdbId } from '../domain/imdb-identity';
import type { TitleCatalog } from '../domain/title-catalog';
import type { BotDatabase } from './bot-database';
import { ImdbTitles } from './imdb-titles';
import { SqlRequestStore } from './sql-request-store';

/** Una chiamata per titolo; Cloudflare Free ne ammette 50 per esecuzione. */
const MAX_CALLS = 40;

const untitled = async (database: BotDatabase) =>
  (await database.read('requests')).flatMap(({ id, data }) => {
    const imdb = extractImdbId(data.id ?? '');
    return imdb && !data.title?.trim() ? [{ id, imdb }] : [];
  });

export const hasMissingTitles = async (database: BotDatabase): Promise<boolean> =>
  (await untitled(database)).length > 0;

/**
 * Le richieste importate dal bot precedente possono non avere il titolo: si chiede a IMDb e si salva,
 * senza toccare altro. `true` se conviene continuare subito in un'altra esecuzione.
 * shortcut: un ID che IMDb non riconosce si richiede a ogni giro; se diventano 40, segnarli.
 */
export const fillMissingTitles = async (
  database: BotDatabase,
  catalog: Pick<TitleCatalog, 'details'> = new ImdbTitles()
): Promise<boolean> => {
  const store = new SqlRequestStore(database);
  const rows = await untitled(database);
  let filled = false;
  const jobs = [...new Set(rows.map(({ imdb }) => imdb))]
    .slice(0, MAX_CALLS)
    .map((imdb) => async () => {
      const title = (await catalog.details({ type: 'movie', imdb }))?.title.trim();
      if (!title) {
        return;
      }
      for (const { id } of rows.filter((row) => row.imdb === imdb)) {
        await store.updateRequest({ request_id: id }, { title });
      }
      filled = true;
    });
  await runWithConcurrency(jobs, 5);
  return filled && (await hasMissingTitles(database));
};
