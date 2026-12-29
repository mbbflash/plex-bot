import { validAirDate } from '../domain/calendar-day';
import { ExpiringCache } from '../domain/expiring-cache';
import type { Filmography, Person, PersonFilm } from '../domain/people';
import { singleLine } from '../domain/user-text';
import { globalFetch } from './global-fetch';
import { entity, imdbId, inOrder, label, readWikidata, type Row } from './wikidata';

// shortcut: intanto gli altri messaggi aspettano, al peggio mezzo minuto; se pesa, va nella sveglia.
const TIMEOUT_MS = 8_000;
const RETRY_MS = 1_000;
const CACHE_MS = 15 * 60_000;
const MAX_NAME = 60;

/** Attori, anche di cinema, TV, teatro e voce, registi e comici. */
const jobs = ['33999', '10800557', '10798782', '2259451', '2405480', '2526255', '3282637', '245068']
  .map((id) => `P106=Q${id}`)
  .join('|');

/** Il nome entra nella ricerca: restano solo lettere, cifre, spazi e apostrofi. */
const searchable = (name: string) =>
  singleLine(name.replace(/[^\p{L}\p{M}\p{N}']+/gu, ' '), MAX_NAME);

const peopleNamed = (name: string) => `SELECT ?who ?pages (SAMPLE(?label) AS ?name)
(SAMPLE(?text) AS ?about) (MIN(?day) AS ?born) WHERE { ${inOrder}
SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "Search";
wikibase:limit 50; mwapi:srlimit "50";
mwapi:srsearch "${name} haswbstatement:P31=Q5 haswbstatement:P345 haswbstatement:${jobs}".
?who wikibase:apiOutputItem mwapi:title. }
?who wikibase:sitelinks ?pages. OPTIONAL{?who wdt:P569 ?day}
OPTIONAL{?who schema:description ?text. FILTER(LANG(?text)="it")} ${label('who')}
} GROUP BY ?who ?pages ORDER BY DESC(?pages)`;

/** Regia, cast e voci. Restano fuori corti, speciali e miniserie TV, pubblicità e opere amatoriali. */
const filmsOf = (person: string) => `SELECT ?imdb (SAMPLE(?label) AS ?title) (MIN(?day) AS ?date)
(MAX(?link=wdt:P57) AS ?directed) (MAX(?link!=wdt:P57) AS ?acted) (COUNT(?kind) AS ?documentary)
WHERE { ${inOrder} VALUES ?link {wdt:P57 wdt:P161 wdt:P725} ?item ?link wd:${person}.
?item wdt:P4947 ?film. ?item wdt:P345 ?imdb. ?item wikibase:sitelinks ?pages. FILTER(?pages>0)
OPTIONAL{?item wdt:P31 ?minor.
FILTER(?minor IN (wd:Q24862,wd:Q17517379,wd:Q1261214,wd:Q1259759,wd:Q1869909,wd:Q2301591))}
FILTER(!BOUND(?minor)) OPTIONAL{?item wdt:P577 ?day}
OPTIONAL{?item wdt:P31|wdt:P136 ?kind. FILTER(?kind=wd:Q93204)} ${label('item')} } GROUP BY ?imdb`;

const personName = (person: string) =>
  `SELECT ?label WHERE { ${inOrder} BIND(wd:${person} AS ?who) ${label('who')} }`;

/** Attori e registi secondo Wikidata, che riceve soltanto il nome cercato. */
export class WikidataPeople {
  private readonly cache = new ExpiringCache<Filmography>(20);

  constructor(
    private readonly fetcher: typeof fetch = globalFetch,
    private readonly retryMs = RETRY_MS
  ) {}

  /** Dal più noto; in fondo chi è stato trovato per un altro nome, come quello di nascita. */
  async search(text: string): Promise<Person[]> {
    const name = searchable(text);
    if (!name) {
      return [];
    }
    const people = (await this.read(peopleNamed(name))).flatMap((row): Person[] => {
      const id = entity(row.who);
      const known = singleLine(row.name ?? '', MAX_NAME);
      // Il primo mestiere basta a distinguere due persone.
      const about = singleLine((row.about ?? '').split(/[,(]/)[0], MAX_NAME);
      const born = /^\d{4}/.exec(row.born ?? '')?.[0];
      return id && known ? [{ id, name: known, about, born }] : [];
    });
    const plain = (value: string) => searchable(value).replaceAll(' ', '').toLowerCase();
    const named = ({ name: known }: Person) => Number(plain(known).includes(plain(name)));
    return people.toSorted((a, b) => named(b) - named(a));
  }

  /** Tutti i film, dal più recente, compresi quelli che devono ancora uscire. */
  async films(person: string): Promise<Filmography> {
    const cached = this.cache.get(person);
    if (cached) {
      return cached;
    }
    const [[who], rows] = await Promise.all([
      this.read(personName(person)),
      this.read(filmsOf(person)),
    ]);
    const films = rows.flatMap((row): PersonFilm[] => {
      const imdb = row.imdb ?? '';
      const title = singleLine(row.title ?? '', MAX_NAME);
      const date = row.date?.slice(0, 10);
      const directed = row.directed === 'true';
      // In un documentario di altri compare quasi sempre come sé stesso.
      return imdbId.test(imdb) && title && (directed || row.documentary === '0')
        ? [
            {
              imdb,
              title,
              date: validAirDate(date) ? date : undefined,
              directed,
              acted: row.acted === 'true',
            },
          ]
        : [];
    });
    const result = {
      name: singleLine(who?.label ?? '', MAX_NAME) || person,
      films: films.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? '')),
    };
    this.cache.set(person, result, CACHE_MS);
    return result;
  }

  /** Ogni tanto Wikidata si blocca o rifiuta una ricerca che subito dopo riesce. */
  private async read(query: string): Promise<Row[]> {
    const once = () => readWikidata(query, AbortSignal.timeout(TIMEOUT_MS), this.fetcher);
    try {
      return await once();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, this.retryMs));
      return once();
    }
  }
}
