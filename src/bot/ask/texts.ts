import type { ContentType } from '../../domain/content-type';

// Frasi brevi, senza codici e senza Markdown: chi legge spesso usa solo questa chat.
export const MY_REQUESTS = 'Le mie richieste';
export const HELP = 'Aiuto';
export const KINDS: Record<ContentType, string> = { movie: 'Film', series: 'Serie TV / Anime' };

/** L'unica uscita, scritta sempre uguale: compare quando si è finito. */
export const HOME = '🏠 Torna all’inizio';
/** Chi non vede il pulsante può scriverlo; un titolo che si chiama solo così è raro. */
export const wantsHome = (typed = ''): boolean =>
  /^(?:🏠\s*)?(?:ricomincia|(?:torna )?(?:indietro|all[’']inizio)|inizio|menu|menù)[.!]?$/iu.test(
    typed.trim()
  );
export const wantsHelp = (typed = ''): boolean => /^aiuto[.!]?$/i.test(typed.trim());
export const isGreeting = (typed = ''): boolean =>
  /^(?:ciao|salve|buongiorno|buonasera)[\s!.]*$/i.test(typed.trim());
/** Oltre questa lunghezza non è un "ok grazie", e le espressioni qui sotto non vanno provate. */
const MAX_REPLY = 40;
export const isCourtesy = (typed = ''): boolean =>
  typed.length <= MAX_REPLY &&
  /^(?:ok|va bene|perfetto|ottimo|👍|🙏)?[\s,!]*(?:grazie(?: mille| tante)?)?[\s!.]*$/iu.test(
    typed.trim()
  );
export const stillOpen =
  'Manca solo la tua risposta. Premi uno dei due pulsanti, oppure scrivimi sì o no.';
export const welcome = 'Tutto a posto. Quando cerchi altro, scrivimi un titolo oppure premi qui.';
/** "sì" e "no" scritti a mano sotto una domanda; `undefined` se è altro, per esempio un titolo. */
export const typedAnswer = (typed = ''): 'yes' | 'no' | undefined => {
  const match =
    typed.length <= MAX_REPLY &&
    /^(?:(s[iì]|ok|va bene|certo|esatto)|no)(?:[\s,]+(?:è )?(?:quest[oa]|grazie))?[\s.!]*$/i.exec(
      typed.trim()
    );
  return match ? (match[1] ? 'yes' : 'no') : undefined;
};

export const hello = 'Ciao! Ti aiuto a trovare film e serie su Plex.';
export const whatNow = 'Che cosa cerchi?';
export const onlyText =
  'Per ora leggo solo il testo. Scrivimi il titolo di un film o di una serie.';

/** Che cosa si sta cercando: un tipo preferito, un titolo qualsiasi o quello che ha un problema. */
export type Wanted = ContentType | 'any' | 'problem';
export const wantedCodes: Record<Wanted, string> = {
  movie: 'm',
  series: 's',
  any: 'a',
  problem: 'p',
};
export const wantedOf = (code?: string): Wanted | undefined =>
  (Object.keys(wantedCodes) as Wanted[]).find((wanted) => wantedCodes[wanted] === code);
export const preferredKind = (wanted: Wanted): ContentType | undefined =>
  wanted === 'movie' || wanted === 'series' ? wanted : undefined;

/**
 * Domande a cui si risponde con un titolo. Che cosa si cerca si riconosce dalla domanda, quindi ogni
 * ultimo paragrafo deve restare diverso dagli altri.
 */
export const questions = {
  title: {
    movie: '🎬 Scrivimi qui sotto il titolo del film.',
    series: '📺 Scrivimi qui sotto il titolo della serie o dell’anime.',
    any: 'Scrivimi qui sotto il titolo.',
    problem: 'Scrivimi qui sotto il titolo che ha un problema.',
  },
  notFound: {
    movie: 'Controlla com’è scritto il film e mandamelo di nuovo.',
    series: 'Controlla com’è scritta la serie e mandamela di nuovo.',
    any: 'Controlla com’è scritto e mandamelo di nuovo.',
    problem: 'Controlla com’è scritto il titolo che ha un problema e mandamelo di nuovo.',
  },
  noMore: {
    movie: 'Scrivimi il film in modo più preciso, magari con l’anno; per esempio Dune 1984.',
    series: 'Scrivimi la serie in modo più preciso, magari con l’anno; per esempio Shogun 2024.',
    any: 'Scrivimelo in modo più preciso, magari con l’anno; per esempio Dune 1984.',
    problem: 'Scrivimi in modo più preciso il titolo che ha un problema, magari con l’anno.',
  },
} satisfies Record<string, Record<Wanted, string>>;
export type Question = keyof typeof questions;

/** Le domande già mandate prima di questo percorso, a cui si può ancora rispondere. */
const older = new Map<string, Wanted>([
  ['Ok, qual è il titolo del film?', 'movie'],
  ['Ok, qual è il titolo della serie o dell’anime?', 'series'],
]);

/** `again` è vero quando la ricerca precedente non aveva portato a nulla. */
export const asked = (question = ''): { wanted: Wanted; again: boolean } | undefined => {
  const last = question.split('\n\n').at(-1)!;
  for (const [name, texts] of Object.entries(questions)) {
    const wanted = (Object.keys(texts) as Wanted[]).find((key) => texts[key] === last);
    if (wanted) {
      return { wanted, again: name !== 'title' };
    }
  }
  const wanted = older.get(last);
  return wanted && { wanted, again: false };
};

export const searchDown = 'Ora non riesco a cercare i titoli. Riprova tra qualche minuto.';
export const incomplete = 'Di questo titolo non trovo i dati che mi servono.';

export const FINISHED = 'Hai finito, non devi fare altro.';
export const watchIt = (type: ContentType): string =>
  `Hai finito. Apri Plex e l${type === 'movie' ? 'o' : 'a'} trovi lì.`;
/** Ogni volta che un titolo si può guardare. */
export const enjoy = 'Buona visione! 🍿';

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
