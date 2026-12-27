import { runWithConcurrency } from '../domain/concurrency';
import { extractImdbId } from '../domain/imdb-identity';
import type { TitleCatalog } from '../domain/title-catalog';
import type { BotDatabase } from './bot-database';
import { SqlRequestStore } from './sql-request-store';

/** Con TMDB di riserva un titolo costa due chiamate; Cloudflare Free ne ammette 50 per esecuzione. */
const MAX_TITLES = 20;
/** Un ID che nessun catalogo riconosce si richiede dopo un mese, non a ogni giro. */
const RETRY_MS = 30 * 24 * 60 * 60_000;

/** Una stagione dice già che è una serie. */
const incomplete = async (database: BotDatabase) =>
  (await database.read('requests')).flatMap(({ id, data }) => {
    const imdb = extractImdbId(data.id ?? '');
    const missing = { title: !data.title?.trim(), type: !data.content_type && !data.season };
    const tried = Date.now() - Date.parse(data.metadata_updated_at ?? '') < RETRY_MS;
    return imdb && !tried && (missing.title || missing.type) ? [{ id, imdb, missing }] : [];
  });

export const hasMissingTitles = async (database: BotDatabase): Promise<boolean> =>
  (await incomplete(database)).length > 0;

/**
 * Le richieste importate dal bot precedente possono non avere titolo o tipo: si cercano e si
 * salvano con la data della ricerca. `true` se conviene continuare subito in un'altra esecuzione.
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
      if (!matches) {
        return;
      }
      const match = matches.find(({ ref }) => ref.imdb === imdb);
      const title = match?.title.trim();
      for (const { id, missing } of rows.filter((row) => row.imdb === imdb)) {
        await store.updateRequest(
          { request_id: id },
          {
            metadata_updated_at: new Date().toISOString(),
            ...(title && missing.title && { title }),
            ...(title && missing.type && { content_type: match?.ref.type }),
          }
        );
      }
      filled = true;
    });
  await runWithConcurrency(jobs, 5);
  return filled && (await hasMissingTitles(database));
};
