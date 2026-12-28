import { boundedText } from './bounded-body';
import { globalFetch } from './global-fetch';

export type Row = Partial<Record<string, string>>;

const MAX_BYTES = 4 * 1024 * 1024;

/** Senza, Wikidata riordina la ricerca e la fa durare fino al limite di tempo. */
export const inOrder = 'hint:Query hint:optimizer "None".';

export const label = (item: string) =>
  `${['it', 'mul', 'en']
    .map(
      (language) =>
        `OPTIONAL{?${item} rdfs:label ?${language}. FILTER(LANG(?${language})="${language}")}`
    )
    .join(' ')} BIND(COALESCE(?it,?mul,?en) AS ?label)`;

export const imdbId = /^tt\d{1,12}$/;
export const entity = (value = ''): string => /\/(Q\d{1,12})$/.exec(value)?.[1] ?? '';

/** Wikidata è libero e senza chiave. */
export const readWikidata = async (
  query: string,
  signal: AbortSignal,
  fetcher: typeof fetch = globalFetch
): Promise<Row[]> => {
  const response = await fetcher('https://query.wikidata.org/sparql', {
    method: 'POST',
    body: new URLSearchParams({ query }),
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'plex-bot/3' },
    signal,
    redirect: 'error',
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Wikidata answered ${response.status}`);
  }
  const data = JSON.parse(await boundedText(response, MAX_BYTES)) as {
    results: { bindings: Record<string, { value: string }>[] };
  };
  return data.results.bindings.map((row) =>
    Object.fromEntries(Object.entries(row).map(([name, { value }]) => [name, value]))
  );
};
