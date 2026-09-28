import type { InlineKeyboardMarkup } from 'grammy/types';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { formatSeason } from '../domain/request';

// I testi MarkdownV2 restano centralizzati qui per non mescolare copy e flussi applicativi.
export const start = `Ciao\\! Sono l\\'assistente del server di Plex di Matteo, ti aiuterò a creare la tua richiesta\\!

Quale tipo di contenuto ti interessa richiedere\\? \\(Premi un pulsante\\)`;

export const searchFail = `Spiacente, non riesco a trovare risultati con questo titolo.`;

export const creation =
  'La tua richiesta è stata inoltrata 👍🏻\nVerrai avvisato quando sarà disponibile su Plex.';

// Il riferimento al log "già soddisfatta" viaggia nel prompt perché il bot non conserva stato.
const seasonPromptReference = /^Rif\. #(\d+)$/m;

export const seasonPrompt = (imdbId: string, logMsgId?: number) => {
  const reference = logMsgId === undefined ? '' : `\n\nRif. #${logMsgId}`;
  return `Quale stagione vuoi richiedere per ${formatItalianImdbUrl(imdbId)}?\n\nPuoi scrivere, ad esempio, 3, S03 oppure stagione 3. Usa S00 per gli speciali.\n\nSe mancano degli episodi, indica la stagione a cui appartengono: segnalerò all'admin fin dove arriva Plex.${reference}`;
};

/** Ricava dal testo di un prompt stagionale l'eventuale riferimento al log "già soddisfatta". */
export const seasonPromptLogReference = (prompt: string): number | undefined => {
  const match = prompt.match(seasonPromptReference)?.[1];
  return match === undefined ? undefined : Number(match);
};

export const invalidSeason =
  'Non riconosco questa stagione. Inserisci un numero intero non negativo, per esempio 3 o S03.';

export const seasonCreation = (seasonCode: string) =>
  `La tua richiesta per ${seasonCode} è stata inoltrata 👍🏻\nVerrai avvisato quando sarà gestita.`;

export const searchProgress = '🔎 Cerco il titolo…';

export const submitProgress =
  '⏳ Sto inoltrando la richiesta…, prima controllo se è già disponibile su Plex.';

// Preambolo mostrato all'utente quando la richiesta non viene inoltrata perché già presente.
export const requestNotForwarded = 'La tua richiesta non è stata inoltrata.\nIl contenuto';

// Stato usato nel canale di log per una richiesta di contenuto già presente su Plex.
export const satisfiedLogStatus = '✅ Già soddisfatta (era già su Plex)';

// Fallback quando Telegram non consente più di cancellare il messaggio "già soddisfatta".
export const retractedLogStatus = (seasonCode: string) =>
  `↪️ Ritirata (convertita in richiesta ${seasonCode})`;

export const matflixStatus = {
  up: '🟢 Matflix è online e raggiungibile.',
  unreachable: '🔴 Matflix non è raggiungibile in questo momento.',
  unknown: '🟠 Non riesco a verificare lo stato di Matflix in questo momento.',
};

export const matflixStatusProgress = '⏳ Sto verificando la connessione a Matflix…';

export const plexUnverifiedSuffix =
  '\n\nHo provato a controllare, ma in questo momento non riesco a verificare la disponibilità su Plex. Ho comunque inoltrato la richiesta: verrà gestita normalmente.';

// Messaggi inviati quando un amministratore cambia lo stato di una richiesta.
const seasonScope = (seasonCode?: string): string => (seasonCode ? ` per *${seasonCode}*` : '');

export const stall = (id: string, seasonCode?: string) =>
  `Purtroppo non è stato possibile trovare ciò che hai chiesto\\. 😔
[La tua richiesta](${formatItalianImdbUrl(id)})${seasonScope(seasonCode)} è stata messa in pausa\\. Si trova ancora nella coda, ma probabilmente non verrà aggiunta a Plex in tempi brevi\\.

Per garantire la miglior qualità possibile dei contenuti, *i film e le serie sono solitamente disponibili quando escono le versioni DVD\\/Blu\\-ray \\(italiane\\)*\\.

Per maggiori informazioni contatta [Matteo](example\\.invalid/contatto)\\.

⏸`;

export const donate = `Il server Plex di [Matteo](example\\.invalid/contatto) è un servizio offerto in modo completamente gratuito e senza limiti, tuttavia presenta delle spese di realizzazione e gestione\\.

Se credi nel progetto e vorresti dare una mano puoi dimostrare il tuo supporto con una *donazione di libero importo* tramite PayPal, in totale sicurezza, cliccando il pulsante sottostate 👇🏻

*Grazie\\!*`;

export const success = (id: string, seasonCode?: string) =>
  `La tua [richiesta](${formatItalianImdbUrl(id)})${seasonScope(seasonCode)} è stata *completata*, puoi goderti i nuovi contenuti su Plex a partire da ora\\. 🎉

Vorresti aiutarci a sostenere i costi del servizio?\nProva il comando /dona\\.

▶ _Buona Visione_`;

export const deny = (id: string, seasonCode?: string) =>
  `Siamo spiacenti, la tua [richiesta](${formatItalianImdbUrl(id)})${seasonScope(seasonCode)} è stata rifiutata\\.

Solitamente la causa rientra tra una di queste possibilità\\:
• L'elemento richiesto è di scarsissima reperibilità, per cui risulta impossibile aggiungerlo all'archivio\\.
• È stata richiesta una produzione seriale molto lunga, che richiede uno spazio di archiviazione eccessivo\\.

Per maggiori informazioni contatta [Matteo](example\\.invalid/contatto)\\.

❌`;

export const myRequests = {
  header: 'Le tue richieste:',
  empty: 'Non hai ancora nessuna richiesta.\n\nPer crearne una premi qui:\n\n👉🏻 /start',
};

// L'avviso viene inviato prima di qualsiasi scrittura persistente.
export const missingName = `Un momento, *non hai ancora impostato il tuo username* su telegram\\!

Prima di inoltrare la tua richiesta devi impostare un username\\.
Puoi farlo quando vuoi dalle impostazioni di telegram, poi torna qui e conferma la richiesta\\.

Per maggiori informazioni: [Cosa sono gli username e come ne ottengo uno?](https://telegram.org/faq/it#d-cosa-sono-gli-username-come-ne-ottengo-uno)`;

export const keyboards: { log: { reply_markup: InlineKeyboardMarkup } } = {
  log: {
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'AGGIUNTO', callback_data: 'success' },
          { text: 'IN ATTESA', callback_data: 'stall' },
          { text: 'DECLINA', callback_data: 'deny' },
        ],
      ],
    },
  },
};

// Scorciatoia agganciata agli esiti terminali: riapre il menù /start (callback start:new).
export const newRequestKeyboard: { reply_markup: InlineKeyboardMarkup } = {
  reply_markup: {
    inline_keyboard: [[{ text: '🔎 Fai una nuova richiesta', callback_data: 'start:new' }]],
  },
};

/** Accoda il riferimento opzionale al messaggio di log "già soddisfatta". */
export const withLogReference = (callbackData: string, logMsgId?: number): string =>
  logMsgId === undefined ? callbackData : `${callbackData}:${logMsgId}`;

const seasonShortcut = (text: string, imdbId: string, season: number, logMsgId?: number) => [
  {
    text: `${text} ${formatSeason(season)}`,
    callback_data: withLogReference(`season:update:${imdbId}:${season}`, logMsgId),
  },
];

/**
 * Tastiera dell'esito "già disponibile" di una serie: scorciatoie sull'ultima stagione regolare
 * e sulla successiva, scelta libera di una stagione e nuova richiesta.
 */
export const presentSeriesKeyboard = (
  imdbId: string,
  latestSeason: number | undefined,
  logMsgId?: number
): { reply_markup: InlineKeyboardMarkup } => ({
  reply_markup: {
    inline_keyboard: [
      ...(latestSeason === undefined
        ? []
        : [
            seasonShortcut('🔄 Nuovi episodi', imdbId, latestSeason, logMsgId),
            seasonShortcut('🆕 Nuova stagione', imdbId, latestSeason + 1, logMsgId),
          ]),
      [
        {
          text: '📺 Altra stagione o episodi',
          callback_data: withLogReference(`season:start:${imdbId}`, logMsgId),
        },
      ],
      ...newRequestKeyboard.reply_markup.inline_keyboard,
    ],
  },
});
