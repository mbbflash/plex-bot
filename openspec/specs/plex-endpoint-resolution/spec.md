# plex-endpoint-resolution Specification

## Purpose

Definire la risoluzione sicura e dinamica dell'endpoint del server Plex configurato, con fallback e recupero entro il budget del controllo.

## Requirements

### Requirement: Discovery vincolata al server configurato

Il sistema SHALL interrogare il servizio Plex Resources esclusivamente tramite HTTPS, SHALL autenticare la richiesta senza inserire token nell'URL e SHALL considerare soltanto il dispositivo server il cui `clientIdentifier` coincide esattamente con il machine identifier configurato. Il sistema SHALL NOT selezionare un altro server associato all'account quando il server configurato è assente, duplicato o privo di connessioni utilizzabili.

#### Scenario: Server configurato pubblicato da Plex

- **WHEN** Plex Resources restituisce un solo dispositivo server con il machine identifier configurato e almeno una connessione valida
- **THEN** il sistema costruisce i candidati esclusivamente dalle connessioni di quel dispositivo

#### Scenario: Account con più server

- **WHEN** Plex Resources restituisce connessioni per il server configurato e per altri server associati allo stesso account
- **THEN** il sistema ignora integralmente gli altri server

#### Scenario: Server configurato non individuabile

- **WHEN** Plex Resources non restituisce esattamente un dispositivo server con il machine identifier configurato
- **THEN** il sistema non seleziona automaticamente alcun altro dispositivo e tratta la discovery come non riuscita

### Requirement: Selezione sicura e deterministica delle connessioni

Il sistema SHALL accettare dalla discovery soltanto URI HTTPS privi di credenziali incorporate e con hostname appartenente alla allowlist Plex configurata dall'applicazione. Il sistema SHALL escludere le connessioni locali nel bot pubblicato, SHALL preferire una connessione remota diretta a una connessione relay e SHALL considerare un relay soltanto quando il relay è esplicitamente abilitato.

#### Scenario: Connessione diretta e relay disponibili

- **WHEN** il server configurato pubblica una connessione remota HTTPS diretta valida e una connessione relay valida e abilitata
- **THEN** il sistema seleziona prima la connessione diretta

#### Scenario: Connessione con schema o host non autorizzato

- **WHEN** una connessione pubblicata usa HTTP, contiene credenziali nell'URI o possiede un hostname fuori allowlist
- **THEN** il sistema scarta la connessione senza inviarle alcun token Plex

#### Scenario: Solo relay disponibile ma disabilitato

- **WHEN** il server configurato pubblica soltanto una connessione relay e il relay non è abilitato
- **THEN** il sistema non usa il relay e prosegue con l'eventuale fallback statico

### Requirement: Cache e invalidazione dell'endpoint

Il sistema SHALL memorizzare l'endpoint risolto per un intervallo finito e SHALL condividere una singola discovery tra richieste concorrenti nello stesso processo. Errori DNS, TLS, di rete, timeout o HTTP 5xx dell'endpoint SHALL invalidare la cache; autenticazione rifiutata, risposta applicativa non valida, machine identifier inatteso o libreria non valida SHALL NOT essere reinterpretati automaticamente come cambio di IP.

#### Scenario: Risoluzione ancora valida

- **WHEN** più controlli nello stesso processo richiedono un endpoint prima della scadenza della cache
- **THEN** il sistema riusa l'endpoint senza interrogare nuovamente Plex Resources

#### Scenario: Discovery concorrente

- **WHEN** più controlli richiedono contemporaneamente un endpoint con cache vuota o scaduta
- **THEN** il sistema esegue una sola richiesta Resources condivisa

#### Scenario: Endpoint obsoleto dopo cambio IP

- **WHEN** l'endpoint in cache fallisce per DNS, TLS, rete, timeout o HTTP 5xx
- **THEN** il sistema invalida l'endpoint e consente una nuova discovery entro il budget del controllo

#### Scenario: Token server rifiutato

- **WHEN** l'endpoint risponde con un errore di autenticazione
- **THEN** il sistema restituisce un errore di autenticazione senza ruotare ciecamente fra altri endpoint

### Requirement: Ultimo indirizzo conosciuto

Il sistema SHALL conservare nel proprio database l'ultimo indirizzo ottenuto da Plex Resources, legato al machine identifier configurato, e SHALL usarlo quando la discovery non riesce o non dà candidati, prima del base URL statico. L'indirizzo conservato SHALL superare gli stessi controlli di schema, hostname e relay di uno appena scoperto e la stessa verifica del machine identifier. Il sistema SHALL NOT riportarlo in log, messaggi, report o backup. Senza un indirizzo conservato né un base URL statico, una discovery scaduta o interrotta dalla rete SHALL essere ripetuta una sola volta entro il budget del controllo.

#### Scenario: Resources non risponde dopo un riavvio del processo

- **WHEN** il processo è ripartito, Plex Resources non risponde e un indirizzo è conservato
- **THEN** il sistema contatta il server a quell'indirizzo

#### Scenario: Server configurato cambiato

- **WHEN** l'indirizzo conservato appartiene a un machine identifier diverso da quello configurato
- **THEN** il sistema non lo contatta e non gli invia alcun token

#### Scenario: Indirizzo non salvabile

- **WHEN** il database rifiuta la scrittura dell'indirizzo
- **THEN** il controllo prosegue con l'indirizzo appena scoperto

### Requirement: Fallback statico di migrazione

Quando un base URL statico è configurato, il sistema SHALL poterlo usare dopo una discovery senza candidati utilizzabili o non riuscita, SHALL sottoporlo alla stessa verifica del machine identifier e SHALL trattarlo come fallback anziché come fonte primaria. Quando nessun fallback è configurato, un errore di discovery SHALL produrre un errore controllato senza richiedere un aggiornamento di configurazione durante l'esecuzione.

#### Scenario: Resources non disponibile con fallback configurato

- **WHEN** Plex Resources non è raggiungibile e il base URL statico è configurato
- **THEN** il sistema tenta il base URL statico e ne verifica l'identità prima di leggere librerie

#### Scenario: Resources non disponibile senza fallback

- **WHEN** Plex Resources non è raggiungibile, nessun indirizzo è conservato e nessun base URL statico è configurato
- **THEN** il sistema termina la risoluzione con un errore controllato destinato a produrre `unknown`

### Requirement: Budget e diagnostica della risoluzione

Discovery, selezione, verifica dell'endpoint e un eventuale singolo recupero SHALL condividere l'AbortSignal e il budget complessivo del controllo di disponibilità. Il sistema SHALL registrare origine dell'endpoint, esito, durata e ragione normalizzata, ma SHALL NOT registrare token, risposte Resources complete, URL completi, hostname, indirizzi IP, machine identifier o porte.

#### Scenario: Recupero entro il budget

- **WHEN** un endpoint obsoleto fallisce e rimane tempo nel budget complessivo
- **THEN** il sistema esegue al massimo una nuova discovery e un nuovo tentativo soggetti allo stesso budget

#### Scenario: Budget esaurito

- **WHEN** discovery o recupero esauriscono il budget complessivo
- **THEN** il sistema interrompe i tentativi e restituisce un errore controllato senza estendere la scadenza

#### Scenario: Diagnostica di un cambio endpoint

- **WHEN** la cache viene invalidata e viene selezionata una nuova connessione
- **THEN** il log permette di distinguere invalidazione, origine e risultato senza contenere dettagli che identifichino endpoint o credenziali
