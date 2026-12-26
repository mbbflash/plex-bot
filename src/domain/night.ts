const DAY_MS = 86_400_000;
/** Le 2 UTC: le 3 in Italia d'inverno, le 4 d'estate. */
const NIGHT_MS = 2 * 3_600_000;

/** La prima notte dopo l'ultimo lavoro; se non c'è mai stato è già il momento. */
export const nextNight = (last: number): number =>
  last ? Math.floor((last - NIGHT_MS) / DAY_MS) * DAY_MS + NIGHT_MS + DAY_MS : 0;
