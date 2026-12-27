import { format, parseISO } from 'date-fns';
import { appVersion } from '../domain/app-version';
import { contactPlace, ownerName } from './contact';
import { serverName } from './server-name';

export const about = () =>
  `${serverName()} bot ver ${appVersion.version} build ${appVersion.buildNumber}\nrilasciato il ${format(parseISO(appVersion.releaseDate), 'dd/MM/yyyy')}`;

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

// Chi arriva si presenta, così Matteo sa a chi dà l'accesso.
export const accessAskName =
  'Ciao! Per usare il bot serve l’ok di Matteo, l’ho appena avvisato. Come ti chiami? Scrivilo qui, così ti riconosce.';

export const accessIntroduced =
  'Grazie, l’ho scritto a Matteo. Ti scrivo io appena sei dentro, non devi fare altro.';

export const accessApproved = 'Matteo ti ha dato l’accesso 🎉';

export const unknownCommand =
  'Non riconosco questo comando. Per avviare una nuova richiesta premi qui:\n\n👉🏻 /start';

export const privateOnly = 'Qui non posso aiutarti. Scrivimi in privato e premi /start.';

/** Sotto i pulsanti che le versioni di prima hanno lasciato nelle chat. */
export const oldButton =
  'Quel messaggio è di una versione precedente e i suoi pulsanti non funzionano più. Ricominciamo da qui; le tue richieste ci sono ancora.';

export const serverStatus = {
  up: () => `🟢 ${serverName()} è online e raggiungibile.`,
  unreachable: () => `🔴 ${serverName()} non è raggiungibile in questo momento.`,
  unknown: () => `🟠 Non riesco a verificare lo stato di ${serverName()} in questo momento.`,
};

export const serverStatusProgress = () => `⏳ Sto verificando la connessione a ${serverName()}…`;

export const donate =
  () => `Il server Plex di ${ownerName()} è un servizio offerto in modo completamente gratuito e senza limiti, tuttavia presenta delle spese di realizzazione e gestione\\.

Se credi nel progetto e vorresti dare una mano puoi dimostrare il tuo supporto con una *donazione di libero importo* tramite PayPal, in totale sicurezza, cliccando il pulsante sottostate 👇🏻

*Grazie\\!*`;
