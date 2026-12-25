import { format, parseISO } from 'date-fns';
import type { InlineKeyboardMarkup } from 'grammy/types';
import { appVersion } from '../domain/app-version';
import type { ContentType } from '../domain/content-type';
import { formatItalianImdbUrl } from '../domain/imdb-identity';
import { contactNames, contactPlace, ownerName } from './contact';

export const about = () =>
  `Matflix bot ver ${appVersion.version} build ${appVersion.buildNumber}\nrilasciato il ${format(parseISO(appVersion.releaseDate), 'dd/MM/yyyy')}`;

// I testi MarkdownV2 restano centralizzati qui per non mescolare copy e flussi applicativi.
export const start = `Ciao\\! Sono l\\'assistente del server di Plex di Matteo, ti aiuterò a creare la tua richiesta\\!

Quale tipo di contenuto ti interessa richiedere\\? \\(Premi un pulsante\\)`;

// Accesso al bot: testi brevi, senza Markdown, usati anche negli avvisi dei pulsanti (max 200).
export const accessRequested =
  'Ciao! Per usare il bot serve l’ok di Matteo. L’ho appena avvisato; ti scrivo io appena sei dentro, non devi fare altro.';

export const accessRegistered =
  'Ciao! Per usare il bot serve l’ok di Matteo. La tua richiesta è registrata; ti scrivo io appena sei dentro.';

export const accessPending =
  'Matteo non ha ancora risposto alla tua richiesta di accesso. Ti scrivo io appena sei dentro, non devi fare altro.';

export const accessDenied = () =>
  `Matteo non ha approvato la tua richiesta di accesso. Se pensi sia un errore, scrivigli${contactPlace()}`;

export const accessRevoked = () =>
  `Il tuo accesso al bot non è più attivo. Se pensi sia un errore, scrivi a Matteo${contactPlace()}`;

export const accessPrivateOnly =
  'Per usare il bot scrivimi in privato e premi Avvia; qui nel gruppo non posso darti l’accesso.';

export const accessApproved = `Matteo ti ha dato l’accesso 🎉\n\n${start}`;

// Percorso semplificato: chi arriva si presenta, così Matteo sa a chi dà l'accesso.
export const accessAskName =
  'Ciao! Per usare il bot serve l’ok di Matteo, l’ho appena avvisato. Come ti chiami? Scrivilo qui, così ti riconosce.';

export const accessIntroduced =
  'Grazie, l’ho scritto a Matteo. Ti scrivo io appena sei dentro, non devi fare altro.';

export const accessApprovedSimple =
  'Matteo ti ha dato l’accesso. Scrivimi il titolo di un film o di una serie e penso a tutto io.';

export const creation =
  'La tua richiesta è stata inoltrata 👍🏻\nVerrai avvisato quando sarà disponibile su Plex.';

export const deliveryPending =
  'Richiesta registrata 👍🏻\nL’inoltro non è ancora completato. Puoi riprovare la conferma o controllare lo stato con /richieste.';

/** Soggetto grammaticale del contenuto, usato negli inviti a correggere il titolo. */
export const contentSubject: Record<ContentType, string> = {
  movie: 'del film',
  series: 'della serie',
};

/** Invito a correggere il titolo cercato; `lead` comprende già il separatore finale. */
export const retryPrompt = (lead: string, subject?: string): string =>
  `${lead}Puoi provare a correggere il nome${subject ? ` ${subject}` : ''} o specificarne l'anno? (scrivimi ora il nome corretto)`;

export const seasonPrompt = (imdbId: string) =>
  `Quale stagione vuoi richiedere per ${formatItalianImdbUrl(imdbId)}?

Puoi scrivere, ad esempio, 3, S03 oppure stagione 3. Usa S00 per gli speciali.`;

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

export const matflixStatus = {
  up: '🟢 Matflix è online e raggiungibile.',
  unreachable: '🔴 Matflix non è raggiungibile in questo momento.',
  unknown: '🟠 Non riesco a verificare lo stato di Matflix in questo momento.',
};

export const matflixStatusProgress = '⏳ Sto verificando la connessione a Matflix…';

export const plexUnverifiedSuffix =
  '\n\nHo provato a controllare, ma in questo momento non riesco a verificare la disponibilità su Plex. La richiesta può comunque essere gestita.';

// Messaggi inviati quando un amministratore cambia lo stato di una richiesta.
const seasonScope = (seasonCode?: string): string => (seasonCode ? ` per *${seasonCode}*` : '');

export const stall = (id: string, seasonCode?: string) =>
  `Purtroppo non è stato possibile trovare ciò che hai chiesto\\. 😔
[La tua richiesta](${formatItalianImdbUrl(id)})${seasonScope(seasonCode)} è stata messa in pausa\\. Si trova ancora nella coda, ma probabilmente non verrà aggiunta a Plex in tempi brevi\\.

Per garantire la miglior qualità possibile dei contenuti, *i film e le serie sono solitamente disponibili quando escono le versioni DVD\\/Blu\\-ray \\(italiane\\)*\\.

Per maggiori informazioni contatta ${contactNames()}\\.

⏸`;

export const donate =
  () => `Il server Plex di ${ownerName()} è un servizio offerto in modo completamente gratuito e senza limiti, tuttavia presenta delle spese di realizzazione e gestione\\.

Se credi nel progetto e vorresti dare una mano puoi dimostrare il tuo supporto con una *donazione di libero importo* tramite PayPal, in totale sicurezza, cliccando il pulsante sottostate 👇🏻

*Grazie\\!*`;

const donationInvite = `Vorresti aiutarci a sostenere i costi del servizio?\nProva il comando /dona\\.\n\n`;

export const success = (id: string, seasonCode?: string, donations = false) =>
  `La tua [richiesta](${formatItalianImdbUrl(id)})${seasonScope(seasonCode)} è stata *completata*, puoi goderti i nuovi contenuti su Plex a partire da ora\\. 🎉

${donations ? donationInvite : ''}▶ _Buona Visione_`;

export const deny = (id: string, seasonCode?: string) =>
  `Siamo spiacenti, la tua [richiesta](${formatItalianImdbUrl(id)})${seasonScope(seasonCode)} è stata rifiutata\\.

Solitamente la causa rientra tra una di queste possibilità\\:
• L'elemento richiesto è di scarsissima reperibilità, per cui risulta impossibile aggiungerlo all'archivio\\.
• È stata richiesta una produzione seriale molto lunga, che richiede uno spazio di archiviazione eccessivo\\.

Per maggiori informazioni contatta ${contactNames()}\\.

❌`;

// L'avviso viene inviato prima di qualsiasi scrittura persistente.
export const missingName = `Un momento, *non hai ancora impostato il tuo username* su telegram\\!

Prima di inoltrare la tua richiesta devi impostare un username\\.
Puoi farlo quando vuoi dalle impostazioni di telegram, poi torna qui e conferma la richiesta\\.

Per maggiori informazioni: [Cosa sono gli username e come ne ottengo uno?](https://telegram.org/faq/it#d-cosa-sono-gli-username-come-ne-ottengo-uno)`;

// Scorciatoia agganciata agli esiti terminali: riapre il menù /start (callback start:new).
export const newRequestKeyboard: { reply_markup: InlineKeyboardMarkup } = {
  reply_markup: {
    inline_keyboard: [[{ text: '🔎 Fai una nuova richiesta', callback_data: 'start:new' }]],
  },
};
