import type { ContentType } from '../../domain/content-type';
import type { ReleasedSeason } from '../../domain/title-catalog';

// Frasi brevi, senza codici e senza Markdown: chi legge spesso usa solo questa chat.
export const MY_REQUESTS = 'Le mie richieste';
export const HELP = 'Aiuto';
export const KINDS: Record<ContentType, string> = { movie: 'Film', series: 'Serie TV / Anime' };

export const RESTART = '🏠 Ricomincia';
/** Chi non vede il pulsante può scriverlo; un titolo che si chiama solo così è raro. */
export const wantsRestart = (typed = ''): boolean =>
  /^(?:🏠\s*)?(?:ricomincia|(?:torna )?indietro|menu|menù)[.!]?$/iu.test(typed.trim());
export const restarted = 'Ricominciamo. Le richieste che hai già fatto restano valide.';
export const whatNow = 'Che cosa cerchi?';

export const welcome =
  'Ciao! Scegli qui sotto Film oppure Serie TV / Anime, poi scrivimi il titolo. Al resto penso io.';
export const onlyText =
  'Per ora leggo solo il testo. Scrivimi il titolo di un film o di una serie.';
export const which = 'È un film o una serie?';
export const searching = 'Cerco il titolo…';

/**
 * Domande a cui si risponde con un titolo. Il tipo scelto si riconosce dalla domanda, quindi il bot
 * non deve ricordarlo: ogni testo deve restare diverso tra film e serie.
 */
export const questions = {
  title: {
    movie: 'Ok, qual è il titolo del film?',
    series: 'Ok, qual è il titolo della serie o dell’anime?',
  },
  notFound: {
    movie: 'Controlla il titolo del film e mandamelo di nuovo; va bene anche in inglese.',
    series: 'Controlla il titolo della serie e mandamelo di nuovo; va bene anche in inglese.',
  },
  noMore: {
    movie:
      'Scrivimi il titolo del film in modo più preciso, magari con l’anno; per esempio Dune 1984.',
    series:
      'Scrivimi il titolo della serie in modo più preciso, magari con l’anno; per esempio Shogun 2024.',
  },
} satisfies Record<string, Record<ContentType, string>>;

/** Detto appena sopra ogni domanda, insieme ai pulsanti per cambiare strada. */
export const situations: Record<keyof typeof questions, Record<ContentType, string>> = {
  title: {
    movie: '🎬 Stai cercando un film.',
    series: '📺 Stai cercando una serie TV o un anime.',
  },
  notFound: {
    movie: 'Non trovo nessun film con questo titolo.',
    series: 'Non trovo nessuna serie con questo titolo.',
  },
  noMore: { movie: 'Non ho altri film da proporti.', series: 'Non ho altre serie da proporti.' },
};

/** Per chi ha scelto il tipo sbagliato; un titolo già scritto si cerca subito nell'altro. */
export const OTHER_KIND: Record<ContentType, string> = {
  movie: 'Cerco una serie TV o un anime',
  series: 'Cerco un film',
};

export const askedKind = (question?: string): ContentType | undefined =>
  (['movie', 'series'] as const).find((type) =>
    Object.values(questions).some((texts) => texts[type] === question)
  );

export const searchDown = 'Ora non riesco a cercare i titoli. Riprova tra qualche minuto.';
export const incomplete =
  'Di questo titolo non trovo i dati che mi servono. Prova a cercarlo con il titolo originale.';

export const promise = 'Ti scrivo io quando arriva.';
export const plexUnknown = '⚠️ Ora non riesco a controllare Plex; puoi chiederlo lo stesso.';
/** Ogni volta che un titolo si può guardare. */
export const enjoy = 'Buona visione! 🍿';
export const absent = '📭 Non c’è ancora su Plex.';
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
    return absent;
  }
  return released.length === 1
    ? `${absent} È uscita una stagione.`
    : `${absent} Sono uscite ${released.length} stagioni.`;
};
