import type { ReleasedSeason } from '../../domain/title-catalog';

// Frasi brevi, senza codici e senza Markdown: chi legge spesso usa solo questa chat.
export const MY_REQUESTS = 'Le mie richieste';
export const HELP = 'Aiuto';
export const MATTEO_URL = 'https://example.invalid/contatto';

export const welcome = 'Ciao! Scrivimi il titolo di un film o di una serie e penso a tutto io.';
export const onlyText =
  'Per ora leggo solo il testo. Scrivimi il titolo di un film o di una serie.';
export const notFound =
  'Non trovo questo titolo. Controlla come è scritto e mandamelo di nuovo; va bene anche in inglese.';
export const searchDown = 'Ora non riesco a cercare i titoli. Riprova tra qualche minuto.';
export const choose = 'Ne ho trovati diversi. Quale cercavi?';
export const noneOfThese =
  'Va bene. Scrivimi il titolo in modo più preciso, magari con l’anno; per esempio Dune 1984.';
export const incomplete =
  'Di questo titolo non trovo i dati che mi servono. Prova a cercarlo con il titolo originale.';

export const promise = 'Ti scrivo io quando arriva.';
export const plexUnknown = 'Ora non riesco a controllare Plex; puoi chiederlo lo stesso.';
export const onPlex = 'È già su Plex. Buona visione!';
export const cancelled = 'Richiesta annullata.';
export const alreadyClosed =
  'Questa richiesta è già stata chiusa, non c’è più niente da annullare.';

/** "1, 2 e 3" */
export const list = (items: (number | string)[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`;

const isRun = (numbers: number[]): boolean =>
  numbers.every((number, index) => !index || number === numbers[index - 1] + 1);

/** Elenca pochi numeri; una serie lunga e continua diventa "dalla 1 alla 12". */
const compact = (numbers: number[], [from, to]: [string, string]): string =>
  numbers.length > 4 && isRun(numbers)
    ? `${from} ${numbers[0]} ${to} ${numbers.at(-1)}`
    : list(numbers);

export const seasons = (numbers: number[]): string =>
  numbers.length === 1
    ? `la stagione ${numbers[0]}`
    : `le stagioni ${compact(numbers, ['dalla', 'alla'])}`;

const MAX_EPISODES = 12;
export const episodes = (numbers: number[]): string => {
  if (numbers.length === 1) {
    return `l’episodio ${numbers[0]}`;
  }
  return numbers.length > MAX_EPISODES && !isRun(numbers)
    ? `${numbers.length} episodi`
    : `gli episodi ${compact(numbers, ['dal', 'al'])}`;
};

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const releasedLine = (released?: ReleasedSeason[]): string => {
  if (!released?.length) {
    return 'Non c’è ancora su Plex.';
  }
  return released.length === 1
    ? 'Non c’è ancora su Plex. È uscita una stagione.'
    : `Non c’è ancora su Plex. Sono uscite ${released.length} stagioni.`;
};
