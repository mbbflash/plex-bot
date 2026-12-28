import { validAirDate } from '../domain/calendar-day';
import { findSagas, type Saga, type SagaLink } from '../domain/sagas';
import { singleLine } from '../domain/user-text';
import { boundedText } from './bounded-body';
import { globalFetch } from './global-fetch';

type Row = Partial<Record<string, string>>;

/** Per tutto il controllo: finché dura, gli altri lavori della sveglia aspettano. */
const TIMEOUT_MS = 180_000;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_NAME = 60;
/** Con questi gruppi una libreria di migliaia di titoli resta sotto le 50 chiamate per esecuzione. */
const LIBRARY_BATCH = 1_000;
const SAGA_BATCH = 60;
const NAME_BATCH = 500;

/** Cataloghi di uno studio, che Wikidata descrive come serie di film; ogni film è una storia a sé. */
const catalogs = new Set(['Q26196748', 'Q56070713', 'Q104830727', 'Q906232']);

/** Senza, Wikidata riordina la ricerca e la fa durare fino al limite di tempo. */
const inOrder = 'hint:Query hint:optimizer "None".';

const label = (item: string) =>
  `${['it', 'mul', 'en']
    .map(
      (language) =>
        `OPTIONAL{?${item} rdfs:label ?${language}. FILTER(LANG(?${language})="${language}")}`
    )
    .join(' ')} BIND(COALESCE(?it,?mul,?en) AS ?label)`;

/**
 * I titoli collegati a `?saga`. Restano fuori corti, pubblicità, opere amatoriali e titoli con meno di
 * dieci pagine nei progetti Wikimedia, come fuori scena e programmi di commento.
 */
const linkedTitles = (start: string) => `SELECT ?saga ?imdb (SAMPLE(?label) AS ?title)
(MIN(?day) AS ?date) (COUNT(?tv) AS ?series) WHERE { ${inOrder} ${start}
?item wikibase:sitelinks ?pages. FILTER(?pages>=10) ?item wdt:P345 ?imdb.
OPTIONAL{?item wdt:P4947 ?film} OPTIONAL{?item wdt:P4983 ?tv} FILTER(BOUND(?film)||BOUND(?tv))
OPTIONAL{?item wdt:P31 ?minor. FILTER(?minor IN (wd:Q24862,wd:Q17517379,wd:Q1869909,wd:Q2301591))}
FILTER(!BOUND(?minor)) VALUES ?when {wdt:P577 wdt:P580} ?item ?when ?day.
${label('item')} } GROUP BY ?saga ?imdb`;

/** I nomi delle saghe, senza gli elenchi e le classifiche. */
const sagaNames = (sagas: string[]) => `SELECT DISTINCT ?saga ?label WHERE { ${inOrder}
VALUES ?saga {${entities(sagas)}}
OPTIONAL{?saga wdt:P31 ?list. FILTER(?list=wd:Q13406463)} FILTER(!BOUND(?list)) ${label('saga')} }`;

const batches = (values: string[], size: number): string[][] =>
  Array.from({ length: Math.ceil(values.length / size) }, (_, index) =>
    values.slice(index * size, (index + 1) * size)
  );

const entities = (ids: string[]): string => ids.map((id) => `wd:${id}`).join(' ');

const imdbId = /^tt\d{1,12}$/;
const entity = (value = ''): string => /\/(Q\d{1,12})$/.exec(value)?.[1] ?? '';

/** Chiunque può scrivere su Wikidata: passa solo ciò che ha la forma attesa. */
const linkOf = (row: Row): SagaLink[] => {
  const saga = entity(row.saga);
  const imdb = row.imdb ?? '';
  const date = row.date?.slice(0, 10);
  const title = singleLine(row.title ?? '', MAX_NAME);
  return saga && imdbId.test(imdb) && validAirDate(date) && title
    ? [{ saga, imdb, title, date, series: Number(row.series) > 0 }]
    : [];
};

/** I legami fra titoli secondo Wikidata, libero e senza chiave; riceve solo codici IMDb. */
export class WikidataSagas {
  constructor(private readonly fetcher: typeof fetch = globalFetch) {}

  /** Una ricerca alla volta: Wikidata limita il tempo di calcolo di ogni indirizzo. */
  async missing(library: ReadonlySet<string>, today: string): Promise<Saga[]> {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const ids = [...library].filter((imdb) => imdbId.test(imdb));
    const libraryValues = batches(ids, LIBRARY_BATCH).map(
      (batch) => `VALUES ?own {${batch.map((imdb) => `"${imdb}"`).join(' ')}}`
    );
    const owned = new Map<string, Set<string>>();
    for (const values of libraryValues) {
      // Franchise e serie di film a cui appartiene ciò che è su Plex.
      const rows = await this.read(
        `SELECT DISTINCT ?own ?saga WHERE { ${inOrder} ${values} VALUES ?link {wdt:P8345 wdt:P179}
?mine wdt:P345 ?own. ?mine ?link ?saga. }`,
        signal
      );
      for (const row of rows) {
        const saga = entity(row.saga);
        if (saga && row.own && !catalogs.has(saga)) {
          owned.set(saga, (owned.get(saga) ?? new Set()).add(row.own));
        }
      }
    }
    const searches = [
      ...batches([...owned.keys()], SAGA_BATCH).map(
        (batch) =>
          `VALUES ?saga {${entities(batch)}} VALUES ?link {wdt:P8345 wdt:P179} ?item ?link ?saga.`
      ),
      // Precedente, successivo e derivati di un titolo, che fa da saga anche quando non ne ha una.
      ...libraryValues.map(
        (values) =>
          `${values} ?saga wdt:P345 ?own. VALUES ?link {wdt:P155 wdt:P156 wdt:P2512} ?saga ?link ?item.`
      ),
    ];
    const links: SagaLink[] = [];
    for (const search of searches) {
      const found = (await this.read(linkedTitles(search), signal)).flatMap(linkOf);
      links.push(...found.filter(({ imdb, date }) => !library.has(imdb) && date <= today));
    }
    const names = new Map<string, string>();
    for (const batch of batches([...new Set(links.map(({ saga }) => saga))], NAME_BATCH)) {
      for (const row of await this.read(sagaNames(batch), signal)) {
        // "Pokémon (franchise)": la parentesi serve solo a Wikidata.
        const name = singleLine((row.label ?? '').replace(/ \([^)]*\)$/, ''), MAX_NAME);
        names.set(entity(row.saga), name);
      }
    }
    return findSagas(links, names, owned);
  }

  private async read(query: string, signal: AbortSignal): Promise<Row[]> {
    const response = await this.fetcher('https://query.wikidata.org/sparql', {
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
  }
}
