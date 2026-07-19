## Why

Gli utenti non dispongono di un modo rapido per distinguere un server Matflix raggiungibile da un'indisponibilità temporanea prima di inoltrare una richiesta. Un comando Telegram dedicato può eseguire un controllo leggero e autorevole senza interrogare l'inventario delle librerie o mostrare dettagli infrastrutturali.

## What Changes

- Aggiungere `/matflixstatus` al menu ufficiale Telegram e riconoscere anche il suffisso `@nome_bot` e le varianti di maiuscole digitate manualmente.
- Eseguire a ogni controllo un probe di rete fresco del server Plex configurato, risolvendo l'endpoint corrente e verificando il machine identifier senza leggere sezioni, librerie o contenuti.
- Distinguere nel dominio e nei messaggi utente fra server raggiungibile, server non raggiungibile e stato non verificabile per problemi di autenticazione, configurazione o identità.
- Limitare discovery, eventuale recupero e probe a un unico budget massimo di cinque secondi.
- Condividere client, resolver e invalidazione endpoint con i controlli di disponibilità Plex, senza basarsi sulla loro cache inventario o sul loro cooldown.
- Registrare soltanto diagnostica normalizzata, senza token, URL, hostname, IP, porte, machine identifier o risposte Plex.

## Capabilities

### New Capabilities

- `plex-server-status`: Comando Telegram e probe sicuro per comunicare lo stato di raggiungibilità del server Matflix configurato.

### Modified Capabilities

Nessuna capability esistente cambia il proprio contratto.

## Impact

- Menu e registrazione comandi Telegram, message handler, template e test di sincronizzazione del menu.
- Porta di dominio per lo stato Plex, adapter infrastrutturale del probe e composizione delle dipendenze del bot.
- `PlexClient` dovrà offrire un probe esplicitamente fresco e condivisibile, distinto dalla verifica d'identità memorizzata usata dalle normali query.
- La change dipende da `resolve-plex-endpoint-dynamically`: prima dell'implementazione la relativa branch deve essere integrata in `develop` oppure questa branch deve essere aggiornata sopra quella implementazione.
- Nessuna nuova credenziale, persistenza, scansione di libreria, schedulazione o notifica automatica.
