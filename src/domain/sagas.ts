/** Un titolo collegato a una saga; il giorno è quello della prima uscita. */
export interface SagaTitle {
  imdb: string;
  title: string;
  date: string;
  series: boolean;
}

export interface SagaLink extends SagaTitle {
  saga: string;
}

export interface Saga {
  id: string;
  name: string;
  /** Quanti titoli della saga sono su Plex; 0 quando i titoli mancanti seguono un titolo solo. */
  owned: number;
  /** Già usciti e assenti da Plex, prima i più recenti. */
  missing: SagaTitle[];
}

/** Raccoglie per saga i titoli mancanti; una saga compresa in un'altra o senza nome non compare. */
export const findSagas = (
  missing: SagaLink[],
  names: ReadonlyMap<string, string>,
  owned: ReadonlyMap<string, ReadonlySet<string>>
): Saga[] => {
  const found = new Map<string, Map<string, SagaTitle>>();
  for (const { saga, ...title } of missing) {
    found.set(saga, (found.get(saga) ?? new Map()).set(title.imdb, title));
  }
  const sagas = [...found].flatMap(([id, titles]) => {
    const name = names.get(id);
    return name ? [{ id, name, titles, owned: owned.get(id)?.size ?? 0 }] : [];
  });
  const kept: typeof sagas = [];
  for (const saga of sagas.toSorted((a, b) => b.titles.size - a.titles.size || b.owned - a.owned)) {
    const ids = [...saga.titles.keys()];
    if (!kept.some(({ titles }) => ids.every((id) => titles.has(id)))) {
      kept.push(saga);
    }
  }
  return kept
    .map(({ titles, ...saga }) => ({
      ...saga,
      missing: [...titles.values()].toSorted((a, b) => b.date.localeCompare(a.date)),
    }))
    .toSorted((a, b) => b.missing[0].date.localeCompare(a.missing[0].date));
};
