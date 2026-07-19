## Context

Il bot registra oggi i comandi `start`, `richieste` e `crediti` e inoltra tutti i messaggi a un unico message handler con dipendenze iniettate. Il controllo Plex esistente è orientato alla disponibilità di un titolo: può cercare sezioni, caricare inventari e applicare cache o cooldown che non rappresentano lo stato corrente del server.

La change `resolve-plex-endpoint-dynamically` introduce discovery, cache endpoint, verifica del machine identifier e retry limitato. Il comando di stato deve riusare quella infrastruttura, ma effettuare un probe di rete fresco: la semplice `verifyServer()` può considerare già verificato un endpoint nel container e quindi non garantisce una nuova richiesta HTTP. Lo stato comunicato descrive la raggiungibilità di Matflix dal bot, non l'uptime assoluto del computer o la possibilità di streaming da ogni rete utente.

## Goals / Non-Goals

**Goals:**

- Esporre `/matflixstatus` nel menu Telegram e riconoscere il comando anche con suffisso bot o casing manuale diverso.
- Effettuare un probe fresco, leggero e vincolato al machine identifier configurato.
- Comunicare in modo onesto tre risultati: online, non raggiungibile e non verificabile.
- Condividere endpoint resolver, retry e client con il controllo disponibilità senza riusarne inventario, esiti recenti o cooldown.
- Terminare entro cinque secondi e mantenere messaggi e log privi di dettagli sensibili.

**Non-Goals:**

- Misurare uptime storico, latenza, versione Plex, stato delle librerie, capacità di streaming o salute del computer host.
- Eseguire monitoraggio periodico, notifiche automatiche o persistenza dei risultati.
- Mostrare all'utente la causa tecnica, il tipo di connessione, l'endpoint o le credenziali.
- Limitare il comando agli amministratori: lo status sintetico sarà disponibile a tutti gli utenti del bot.
- Rendere questa change indipendente dalla discovery dinamica già progettata.

## Decisions

### 1. Comando canonico minuscolo con riconoscimento tollerante

Il menu registrerà `matflixstatus`, perché Telegram accetta nei `BotCommand` soltanto lettere inglesi minuscole, numeri e underscore. L'handler userà il matcher comandi esistente, che accetta il suffisso `@nome_bot` e ignora il casing; pertanto anche `/MatflixStatus` digitato manualmente continuerà a funzionare.

Il comando sarà aggiunto alla stessa lista usata da polling locale e sincronizzazione post-deploy, preservando un'unica fonte autorevole per il menu.

Alternativa scartata: registrare `MatflixStatus`. Telegram rifiuterebbe il menu come comando non valido.

### 2. Porta di dominio tri-state

Introdurre una porta `PlexServerStatus` con `check()` che restituisce esclusivamente:

- `up`: endpoint raggiunto e machine identifier esatto;
- `unreachable`: il server non è raggiungibile dal bot dopo l'eventuale recupero endpoint;
- `unknown`: il bot non può formulare una conclusione affidabile per discovery, autenticazione, configurazione, risposta o identità inattesa.

L'adapter infrastrutturale mapperà gli errori normalizzati del client senza far dipendere handler e template da `PlexClientError` o da cause di rete.

Alternativa scartata: stato binario. Un token rifiutato o un machine mismatch non prova che il server sia spento e produrrebbe un falso “down”.

### 3. Probe sempre fresco, cache endpoint ammessa

`PlexClient` esporrà un'operazione di probe distinta che forza una nuova richiesta `GET /` e una nuova verifica del machine identifier anche quando lo stesso endpoint era già verificato nel container. Il resolver può riusare un endpoint non scaduto; se il probe fallisce per un errore qualificante, l'invalidazione e il singolo retry della discovery dinamica restano applicabili.

Il probe non chiamerà `/library/sections` e non leggerà sezioni, inventario, metadati o episodi. Richieste status sovrapposte nello stesso processo potranno condividere la medesima promise in-flight per evitare duplicazione, ma il risultato non sarà memorizzato dopo il completamento: una richiesta successiva avvierà un nuovo probe.

Alternativa scartata: usare `PlexAvailability.find()`. Richiederebbe un contenuto artificiale, potrebbe scansionare librerie e confonderebbe reachability con disponibilità del catalogo.

### 4. Un solo client condiviso nella composition root

La composition root costruirà un unico `PlexClient` per configurazione e lo inietterà sia in `CachedPlexAvailability` sia nell'adapter `PlexServerStatus`. In questo modo entrambi condividono resolver, cache endpoint e invalidazione, mentre mantengono politiche applicative separate.

Quando Plex non è configurato, una implementazione disabled della porta restituirà `unknown`; il message handler non inizializzerà direttamente adapter infrastrutturali.

Alternativa scartata: creare un secondo client per il comando. Produrrebbe discovery e cache divergenti e raddoppierebbe le chiamate concorrenti.

### 5. Budget unico e classificazione prudente

Ogni `check()` creerà un unico `AbortSignal` con scadenza massima di cinque secondi, propagato a discovery, verifica, invalidazione e retry. DNS, TLS, rete, timeout e HTTP 5xx dell'endpoint dopo il recupero produrranno `unreachable`. Discovery Resources fallita senza endpoint, HTTP non qualificanti, autenticazione, risposta non valida e machine mismatch produrranno `unknown`.

L'adapter registrerà stato, durata e ragione normalizzata. Non registrerà token, URL, hostname, IP, porta, machine identifier, payload Resources o risposta server.

### 6. Un solo messaggio finale

Il comando invierà un solo messaggio conclusivo per evitare di riempire la chat con messaggi di avanzamento persistenti:

- `🟢 Matflix è online e raggiungibile.`
- `🔴 Matflix non è raggiungibile in questo momento.`
- `🟠 Non riesco a verificare lo stato di Matflix in questo momento.`

Il testo non mostrerà durata né suggerirà modifiche di configurazione agli utenti comuni.

Alternativa scartata: inviare prima “Controllo…”. Il budget è breve e un secondo messaggio produrrebbe rumore senza migliorare l'esito.

## Risks / Trade-offs

- **Una connessione riuscita non garantisce lo streaming** → descrivere esplicitamente il risultato come raggiungibilità del server dal bot.
- **Un endpoint cacheato può essere obsoleto** → forzare il probe e riusare invalidazione più rediscovery della change endpoint dinamico.
- **Comando ripetuto può aumentare le chiamate Plex** → condividere soltanto i probe concorrenti, senza restituire risultati storici come freschi.
- **Problemi di configurazione potrebbero sembrare downtime** → riservare `unreachable` ai soli errori endpoint qualificanti e usare `unknown` negli altri casi.
- **La branch prerequisite non è ancora integrata** → non iniziare l'implementazione finché `resolve-plex-endpoint-dynamically` non è in `develop` oppure finché questa branch non è basata su quella change.
- **Dettagli operativi nei log o nei messaggi** → test negativi espliciti su token, URL, host, IP, porte e machine identifier.

## Migration Plan

1. Completare e integrare `resolve-plex-endpoint-dynamically` in `develop`, quindi aggiornare la branch `agent/add-matflix-status-command` da `develop`.
2. Introdurre porta di dominio e probe fresco del client con test unitari, senza registrare ancora il comando.
3. Condividere il client nella composition root e collegare l'adapter status al message handler.
4. Registrare `matflixstatus`, aggiungere template e test end-to-end del message handler e del menu.
5. Eseguire `npm run check` senza comandi Serverless autenticati locali.
6. Pubblicare la feature branch verso `develop`, attendere `Quality checks` e verificare in staging i tre stati prima di una release separata `develop` → `main`.

Rollback: revert su `develop` e normale release. La rimozione del comando e della porta non comporta migrazioni dati, secret o risorse cloud.

## Open Questions

Nessuna decisione funzionale aperta. Timeout e wording possono essere affinati dai test di staging senza cambiare il contratto tri-state.
