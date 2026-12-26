export type RecapKind = 'film' | 'series' | 'anime';

/** Un titolo della libreria, con quanto serve per capire se è già stato annunciato. */
export interface LibraryTitle {
  /** Tutti gli identificativi noti: basta riconoscerne uno. */
  keys: string[];
  kind: RecapKind;
  title: string;
  year?: number;
  addedAt: number;
  seasons: { number: number; addedAt: number }[];
}

/** Ciò che il recap sa delle librerie, con quello che chi lo approva deve sapere. */
export interface LibraryReading {
  titles: LibraryTitle[];
  warnings: string[];
}

export interface RecapItem {
  title: string;
  year?: number;
  addedAt: number;
  /** Presente quando la serie c'era già e sono arrivate solo queste stagioni. */
  seasons?: number[];
}

export interface RecapNews {
  film: RecapItem[];
  series: RecapItem[];
  anime: RecapItem[];
  seasons: RecapItem[];
  /** Tutto ciò che questo recap annuncia, da ricordare quando viene pubblicato. */
  keys: string[];
}

const seasonKeys = (keys: string[], season: number) => keys.map((key) => `${key}:${season}`);

const allKeys = ({ keys, seasons }: LibraryTitle) => [
  ...keys,
  ...seasons.flatMap(({ number }) => seasonKeys(keys, number)),
];

const merged = (first: LibraryTitle, second: LibraryTitle): LibraryTitle => {
  const seasons = new Map(first.seasons.map((season) => [season.number, season]));
  for (const season of second.seasons) {
    const known = seasons.get(season.number);
    if (!known || season.addedAt < known.addedAt) {
      seasons.set(season.number, season);
    }
  }
  return {
    ...first,
    // Vale la scelta più precisa: un film può stare anche in una libreria di cartoni.
    kind: second.kind === 'anime' ? 'anime' : first.kind,
    keys: [...new Set([...first.keys, ...second.keys])],
    addedAt: Math.min(first.addedAt, second.addedAt),
    seasons: [...seasons.values()],
  };
};

/** Lo stesso titolo in due librerie, per esempio in HD e in 4K, conta una volta sola. */
const withoutCopies = (titles: LibraryTitle[]): LibraryTitle[] => {
  const byKey = new Map<string, LibraryTitle>();
  for (const title of titles) {
    const copies = new Set(title.keys.flatMap((key) => byKey.get(key) ?? []));
    const whole = [...copies].reduce(merged, title);
    whole.keys.forEach((key) => byKey.set(key, whole));
  }
  return [...new Set(byKey.values())];
};

/** Il punto di partenza: ciò che c'era fino a `since` è noto e non verrà mai annunciato. */
export const knownSince = (titles: LibraryTitle[], since: number): string[] =>
  withoutCopies(titles)
    .filter(({ addedAt }) => addedAt <= since)
    .flatMap((title) =>
      allKeys({ ...title, seasons: title.seasons.filter(({ addedAt }) => addedAt <= since) })
    );

/**
 * Conta l'identità del titolo e non la data: un file sostituito, una libreria riletta o un disco
 * scollegato e ricollegato non fanno tornare nuovo un titolo già annunciato.
 */
export const findNews = (titles: LibraryTitle[], known: ReadonlySet<string>): RecapNews => {
  const news: RecapNews = { film: [], series: [], anime: [], seasons: [], keys: [] };
  const isKnown = (keys: string[]) => keys.some((key) => known.has(key));
  for (const title of withoutCopies(titles)) {
    const { kind, keys, seasons } = title;
    const item = { title: title.title, year: title.year, addedAt: title.addedAt };
    if (!isKnown(keys)) {
      news[kind].push(item);
      news.keys.push(...allKeys(title));
      continue;
    }
    const added = seasons.filter(({ number }) => !isKnown(seasonKeys(keys, number)));
    if (added.length) {
      news.seasons.push({
        ...item,
        addedAt: Math.min(...added.map(({ addedAt }) => addedAt)),
        seasons: added.map(({ number }) => number).toSorted((a, b) => a - b),
      });
      news.keys.push(...added.flatMap(({ number }) => seasonKeys(keys, number)));
    }
  }
  for (const list of [news.film, news.series, news.anime, news.seasons]) {
    list.sort((a, b) => a.addedAt - b.addedAt);
  }
  return news;
};

const seasonCount = ({ seasons }: RecapNews) =>
  seasons.reduce((total, item) => total + (item.seasons?.length ?? 0), 0);

export const newsCounts = (news: RecapNews) => ({
  film: news.film.length,
  series: news.series.length,
  anime: news.anime.length,
  seasons: seasonCount(news),
});

export const newsTotal = (news: RecapNews): number =>
  Object.values(newsCounts(news)).reduce((total, count) => total + count, 0);
