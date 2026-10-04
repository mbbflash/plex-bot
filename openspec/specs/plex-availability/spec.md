# plex-availability Specification

## Purpose

Definire il controllo sicuro e autorevole della disponibilità di film e serie nelle sole librerie autorizzate del server Plex configurato.

## Requirements

### Requirement: Vincolo al server Matflix autorizzato

Il sistema SHALL risolvere le connessioni Plex esclusivamente dal dispositivo Resources il cui `clientIdentifier` coincide con quello configurato per `Matflix Plex Server`, oppure dall'URL statico esplicitamente configurato come fallback. Prima di leggere sezioni o contenuti, il sistema SHALL verificare che il `machineIdentifier` restituito dall'endpoint selezionato coincida con quello configurato. Il sistema SHALL NOT scoprire, selezionare o interrogare automaticamente altri server associati all'account Plex.

#### Scenario: Identità Matflix valida tramite endpoint dinamico

- **WHEN** Plex Resources pubblica una connessione autorizzata per il machine identifier configurato e il server raggiunto restituisce il medesimo `machineIdentifier`
- **THEN** il sistema può interrogare esclusivamente le librerie autorizzate di quel server

#### Scenario: Identità Matflix valida tramite fallback statico

- **WHEN** la discovery non produce una connessione utilizzabile, un fallback statico è configurato e il server raggiunto restituisce il `machineIdentifier` atteso
- **THEN** il sistema può interrogare esclusivamente le librerie autorizzate di quel server

#### Scenario: Identità server inattesa

- **WHEN** un endpoint dinamico o statico restituisce un `machineIdentifier` diverso da quello configurato
- **THEN** il sistema non legge alcuna libreria da quell'endpoint, registra un errore privo di credenziali o dettagli infrastrutturali e tratta il controllo disponibilità come non riuscito

#### Scenario: Solo un altro server è disponibile

- **WHEN** Plex Resources non contiene il server configurato ma contiene uno o più server differenti
- **THEN** il sistema non interroga tali server e tratta la discovery come non riuscita

### Requirement: Whitelist delle librerie

Il sistema SHALL cercare film e serie soltanto nelle section ID configurate rispettivamente nella whitelist film e nella whitelist serie. Ogni section ID SHALL essere validata rispetto alle sezioni esposte da Matflix e al tipo atteso (`movie` o `show`). Playlist, librerie non configurate e nuove librerie aggiunte in futuro SHALL essere escluse finché non vengono autorizzate esplicitamente.

#### Scenario: Film presente in una libreria autorizzata

- **WHEN** l'ID IMDb di un film compare in almeno una section ID della whitelist film
- **THEN** il sistema considera il film presente e restituisce il nome della relativa libreria

#### Scenario: Contenuto presente solo fuori whitelist

- **WHEN** l'ID IMDb compare esclusivamente in una libreria di Matflix non configurata per quel tipo
- **THEN** il sistema non considera il contenuto presente ai fini del bot

### Requirement: Corrispondenza esatta tramite ID IMDb

Il sistema SHALL determinare la presenza confrontando l'ID IMDb risolto dal bot con i GUID esterni restituiti da Plex, normalizzando sia il formato moderno `imdb://tt...` sia i GUID IMDb legacy. Titolo e anno SHALL NOT essere sufficienti da soli per dichiarare un contenuto presente.

#### Scenario: Titoli omonimi

- **WHEN** Plex contiene un titolo testualmente uguale ma con un ID IMDb diverso da quello risolto
- **THEN** il sistema non dichiara il contenuto presente

#### Scenario: GUID IMDb legacy

- **WHEN** un elemento autorizzato espone il medesimo ID nel formato legacy `com.plexapp.agents.imdb://tt...?`
- **THEN** il sistema riconosce comunque la corrispondenza

### Requirement: Ricerca rapida con verifica IMDb esatta

Prima di consultare o ricaricare l'inventario completo, il sistema SHALL cercare il titolo del contenuto separatamente in ogni libreria autorizzata del tipo richiesto e SHALL richiedere i GUID esterni dei candidati. Il sistema SHALL dichiarare un contenuto presente soltanto quando almeno un candidato espone l'IMDb ID risolto, normalizzato nei formati moderno o legacy; il titolo da solo SHALL NOT produrre un match positivo.

Per le serie, un match rapido SHALL essere riconciliato con l'inventario completo valido e con la lettura degli episodi di tutte le copie prima di restituire una copertura verificata. Per i film un match positivo SHALL continuare a consentire la risposta rapida.

Il titolo usato per la ricerca rapida SHALL essere il titolo IMDb del contenuto già disponibile nel processo, per esempio nella cache dei metadati popolata dalla ricerca. Il sistema SHALL NOT effettuare richieste di rete per ottenere il titolo durante un controllo di disponibilità; quando il titolo non è disponibile, il sistema SHALL omettere la ricerca rapida e SHALL procedere direttamente con l'inventario.

Un errore della sola ricerca per titolo in una libreria, diverso dalla scadenza del budget, SHALL NOT far fallire il controllo: il sistema SHALL proseguire con il fallback sull'inventario entro il budget rimasto. Gli errori della verifica dell'identità del server o della validazione delle librerie SHALL continuare a produrre `unknown`.

#### Scenario: Candidato esatto trovato rapidamente

- **WHEN** la ricerca per titolo di un film in una libreria autorizzata restituisce più candidati e uno espone l'IMDb ID risolto
- **THEN** il sistema dichiara il contenuto presente usando esclusivamente il candidato con IMDb ID esatto senza caricare l'inventario completo

#### Scenario: Titolo omonimo con IMDb diverso

- **WHEN** la ricerca rapida restituisce un titolo testualmente uguale ma con un IMDb ID diverso
- **THEN** il sistema non dichiara il contenuto presente sulla base del titolo

#### Scenario: Ricerca confinata alla whitelist

- **WHEN** viene eseguita la ricerca rapida per un film o una serie
- **THEN** il sistema interroga soltanto le section ID autorizzate per quel tipo e non usa una ricerca globale su librerie escluse

#### Scenario: Titolo IMDb già in cache

- **WHEN** l'utente preme "👍 Sì, è questa" per una serie il cui titolo IMDb è già nella cache dei metadati del processo
- **THEN** il controllo esegue la ricerca rapida con quel titolo prima di consultare l'inventario

#### Scenario: Titolo IMDb non disponibile

- **WHEN** un controllo interattivo avviene in un processo che non possiede il titolo IMDb del contenuto
- **THEN** il sistema non interroga IMDb e procede con l'inventario completo

#### Scenario: Errore della sola ricerca per titolo

- **WHEN** la ricerca per titolo in una libreria autorizzata fallisce per un errore di rete o una risposta non valida e il budget non è scaduto
- **THEN** il sistema consulta l'inventario e restituisce `present` o `absent` secondo il suo contenuto

#### Scenario: Match rapido di una serie

- **WHEN** la ricerca per titolo trova una copia esatta di una serie
- **THEN** il sistema riconcilia le copie con l’inventario valido e legge tutte quelle note prima di fornire copertura stagionale

### Requirement: Fallback autorevole per l'assenza

L'assenza di un match nella ricerca rapida SHALL NOT essere considerata prova che il contenuto sia assente. Quando nessun candidato espone l'IMDb ID esatto, o quando la ricerca rapida è stata omessa o non è riuscita, il sistema SHALL consultare un inventario completo ancora valido oppure SHALL attendere l'aggiornamento dell'inventario entro il budget complessivo del controllo.

#### Scenario: Titolo localizzato diversamente su Plex

- **WHEN** la ricerca rapida non trova il contenuto perché il titolo Plex differisce dal titolo IMDb ma l'inventario contiene lo stesso IMDb ID
- **THEN** il fallback trova il match e il sistema dichiara il contenuto presente

#### Scenario: Nessun match anche nell'inventario

- **WHEN** la ricerca rapida non trova un IMDb ID esatto e l'inventario completo valido non contiene quell'ID
- **THEN** il sistema restituisce `absent`

### Requirement: Informazioni per un film presente

Quando un film risulta presente, il sistema SHALL restituire per ogni copia autorizzata trovata dal percorso eseguito il nome della libreria e la data di aggiunta ricavata da `addedAt`, nel formato `Aggiunto il <data>[ alle HH:MM] (<età>)` definito da "Formato della data e dell'età di caricamento". Il percorso rapido SHALL NOT essere presentato come elenco esaustivo di tutte le copie; l'inventario fornisce le copie note entro il proprio TTL. Il sistema SHALL distinguere `addedAt` dalla data di uscita `originallyAvailableAt`.

#### Scenario: Film presente con data di aggiunta

- **WHEN** un film richiesto è presente nella libreria `Film e Animazione` con un valore `addedAt` valido
- **THEN** il messaggio indica che è già disponibile, mostra `Film e Animazione` e una data nel formato “Aggiunto il 21 dicembre 2024 (… fa)”

#### Scenario: Film aggiunto da molti anni

- **WHEN** il film è stato aggiunto il 16 gennaio 2018 e sono passati 104 mesi
- **THEN** il messaggio mostra “Aggiunto il 16 gennaio 2018 (8 anni fa)”

#### Scenario: Film aggiunto di recente

- **WHEN** il film è stato aggiunto 2 ore fa
- **THEN** la data include l'orario e l'età è `2 ore fa`

#### Scenario: Data di aggiunta assente

- **WHEN** Plex restituisce il film ma non un valore `addedAt` valido
- **THEN** il messaggio dichiara il film presente senza inventare una data

### Requirement: Avanzamento di una serie presente

Dopo aver riconciliato tutte le copie note con un inventario completo valido, il sistema SHALL leggere con paginazione completa i suoi episodi e SHALL restituire separatamente per ogni libreria:

- stagioni regolari disponibili;
- episodio regolare numericamente più avanzato, ordinato per coppia `(parentIndex, index)`, e la sua data `addedAt`;
- eventuale numero di episodi speciali con `parentIndex = 0`;
- per ogni stagione, l'elenco ordinato e senza duplicati degli indici degli episodi numerati.

#### Scenario: Serie con più stagioni e speciali

- **WHEN** una serie contiene episodi regolari fino a stagione 3 episodio 4 e due episodi nella stagione 0
- **THEN** il messaggio mostra le stagioni `S01, S02, S03`, “Ultimo episodio caricato: S03E04”, la data di aggiunta di `S03E04` e “Speciali disponibili: 2”

#### Scenario: Episodio precedente aggiunto più recentemente

- **WHEN** `S01E02` è stato aggiunto dopo `S03E04`
- **THEN** il sistema continua a indicare `S03E04` e la data `addedAt` di `S03E04`, perché “ultimo episodio” significa episodio numericamente più avanzato

#### Scenario: Serie presente in più librerie

- **WHEN** lo stesso ID IMDb compare in due librerie serie autorizzate con coperture diverse
- **THEN** il risultato contiene due voci separate senza fondere stagioni o episodi tra le librerie

#### Scenario: Serie con soli speciali

- **WHEN** una serie presente contiene soltanto episodi con `parentIndex = 0`
- **THEN** il messaggio indica che sono disponibili soltanto speciali e non inventa un episodio regolare più avanzato

#### Scenario: Indici degli episodi di una stagione

- **WHEN** la stagione 3 contiene episodi con `index` 1, 2, 3, 5 e un duplicato di 2
- **THEN** l'avanzamento della stagione 3 riporta gli indici `[1, 2, 3, 5]`

### Requirement: Paginazione e cache dell'inventario

Il sistema SHALL paginare tutte le risposte Plex che possono essere parziali, inclusi inventario di sezione, candidati della ricerca rapida ed episodi. Il sistema SHALL memorizzare in cache per un intervallo definito dall'applicazione l'inventario IMDb completo e gli esiti recenti dei controlli; il dettaglio episodi SHALL essere richiesto soltanto per una serie già individuata. Le cache in memoria SHALL essere trattate come ottimizzazioni best-effort del singolo processo e la correttezza SHALL NOT dipendere dalla loro sopravvivenza tra invocazioni serverless.

L'aggiornamento dell'inventario SHALL avere un budget proprio di nove secondi dal suo avvio, indipendente dal budget del controllo che lo ha avviato. La scadenza del budget di un singolo controllo SHALL NOT interrompere un aggiornamento in corso: se l'aggiornamento termina con successo mentre il processo è attivo, il sistema SHALL memorizzare l'inventario in cache. Nello stesso processo SHALL esistere al massimo un aggiornamento in corso, e i controlli successivi SHALL attenderne l'esito entro il proprio budget invece di avviarne un altro. Un aggiornamento completato o fallito senza nessun controllo in attesa SHALL NOT produrre errori non gestiti.

#### Scenario: Serie con più di una pagina di episodi

- **WHEN** l'endpoint `grandchildren` indica che esistono più episodi di quelli contenuti nella prima pagina
- **THEN** il sistema richiede le pagine successive prima di calcolare stagioni ed episodio più avanzato

#### Scenario: Cache inventario non scaduta

- **WHEN** la ricerca rapida non produce un match e l'inventario in memoria è ancora valido
- **THEN** il sistema riutilizza l'inventario senza scaricare nuovamente tutte le librerie

#### Scenario: Invocazione in un nuovo container

- **WHEN** una richiesta viene gestita da un processo che non possiede la cache di un processo precedente
- **THEN** il sistema esegue normalmente il controllo con ricerca rapida e fallback senza assumere che la cache condivisa esista

#### Scenario: Aggiornamento più lento del controllo

- **WHEN** il budget di un controllo scade mentre l'aggiornamento dell'inventario è ancora in corso e l'aggiornamento termina con successo prima del proprio budget, mentre il processo è attivo
- **THEN** il controllo restituisce `unknown`, l'inventario aggiornato viene memorizzato in cache e un controllo successivo nello stesso processo lo riutilizza senza scaricare nuovamente le librerie

#### Scenario: Controlli concorrenti durante un aggiornamento

- **WHEN** un secondo controllo che richiede l'inventario inizia mentre un aggiornamento è già in corso
- **THEN** il secondo controllo attende lo stesso aggiornamento e non avvia nuove richieste di inventario verso Plex

### Requirement: Degrado sicuro in caso di errore Plex

Il controllo disponibilità SHALL distinguere tra `present`, `absent` e `unknown`. L'intera operazione SHALL rispettare un budget massimo di otto secondi, comprensivo di ricerca rapida, attesa del fallback, paginazione e dettagli necessari all'esito. Timeout, errori di rete o HTTP, risposte non valide, autenticazione fallita e identità server inattesa SHALL produrre `unknown`; il token Plex SHALL essere inviato soltanto tramite header e SHALL NOT apparire nei log o nei messaggi Telegram.

Dopo un esito `unknown`, il processo SHALL memorizzare il fallimento per un intervallo che dipende dalla causa, e durante quell'intervallo SHALL restituire immediatamente `unknown` ai controlli successivi nello stesso processo, senza interrogare nuovamente Plex:

- sessanta secondi per errori di rete o HTTP, risposte non valide, autenticazione fallita, identità server inattesa e librerie non valide;
- quindici secondi per la scadenza del budget, quando nessun aggiornamento dell'inventario è in corso;
- nessun intervallo per la scadenza del budget mentre un aggiornamento dell'inventario è ancora in corso: i controlli successivi SHALL attendere quell'aggiornamento.

Un controllo riuscito successivo, o un aggiornamento dell'inventario riuscito, SHALL rimuovere lo stato di fallimento. Questa memoria SHALL essere best-effort e locale al processo serverless.

Ogni controllo SHALL produrre un evento diagnostico con percorso, esito, durata, eventuale causa e l'indicazione se ha atteso un aggiornamento dell'inventario. Ogni aggiornamento dell'inventario SHALL produrre un evento diagnostico con durata ed esito. Gli eventi SHALL NOT contenere token, URL o altre credenziali.

#### Scenario: Plex non raggiungibile

- **WHEN** il controllo supera il budget complessivo o termina con un errore di rete
- **THEN** il sistema restituisce `unknown` entro otto secondi e non afferma che il contenuto sia assente

#### Scenario: Primo controllo in un container freddo

- **WHEN** in un processo senza inventario in cache il controllo scade prima che l'aggiornamento dell'inventario sia completato
- **THEN** il sistema restituisce `unknown`, non attiva alcun cooldown e il controllo successivo si aggancia all'aggiornamento in corso oppure usa l'inventario già memorizzato

#### Scenario: Timeout senza aggiornamento in corso

- **WHEN** un controllo scade con l'inventario già valido in cache, per esempio durante la lettura degli episodi
- **THEN** il sistema restituisce `unknown` e, per i successivi quindici secondi, restituisce immediatamente `unknown` senza interrogare Plex

#### Scenario: Nuovo controllo durante il cooldown

- **WHEN** un controllo viene richiesto nello stesso processo entro sessanta secondi da un esito `unknown` dovuto a un errore di rete, HTTP, autenticazione, identità o risposta non valida
- **THEN** il sistema restituisce immediatamente `unknown` senza effettuare richieste HTTP verso Plex

#### Scenario: Token o configurazione non validi

- **WHEN** Plex rifiuta l'autenticazione o l'identità o le librerie configurate non risultano valide
- **THEN** il sistema registra soltanto diagnostica sicura, restituisce `unknown` e non espone credenziali o dettagli infrastrutturali all'utente

### Requirement: Formato della data e dell'età di caricamento

Il sistema SHALL descrivere il momento in cui un contenuto è stato caricato su Plex con una data assoluta e un'età relativa, nella forma `il <data>[ alle HH:MM] (<età>)`. La data SHALL essere in italiano nel fuso `Europe/Rome` (`il 12 settembre 2026`). Se sono passati meno di 7 giorni, SHALL includere l'orario (`il 28 settembre 2026 alle 21:40`).

L'età SHALL usare al massimo due unità, troncate per difetto e scritte per intero, al singolare quando il valore è 1:

- meno di 1 minuto, oppure una data nel futuro: `pochi istanti fa`;
- meno di 60 minuti: `N minuti fa`;
- meno di 24 ore: `N ore fa`;
- meno di 7 giorni: `N giorni e M ore fa`, oppure `N giorni fa` se `M` è 0;
- meno di 60 giorni: `N giorni fa`;
- meno di 12 mesi, con mesi = giorni / 30,44 troncato: `N mesi fa`;
- altrimenti: `N anni fa`, con anni = mesi / 12 troncato.

#### Scenario: Caricamento di pochi minuti fa

- **WHEN** il contenuto è stato caricato 25 minuti e 40 secondi fa
- **THEN** l'età è `25 minuti fa` e la data include l'orario

#### Scenario: Singolare

- **WHEN** il contenuto è stato caricato 1 ora e 10 minuti fa
- **THEN** l'età è `1 ora fa`

#### Scenario: Giorni e ore nella prima settimana

- **WHEN** il contenuto è stato caricato 1 giorno, 6 ore e 30 minuti fa
- **THEN** l'età è `1 giorno e 6 ore fa` e la data include `alle HH:MM`

#### Scenario: Giorni esatti nella prima settimana

- **WHEN** il contenuto è stato caricato 3 giorni e 20 minuti fa
- **THEN** l'età è `3 giorni fa`

#### Scenario: Oltre la prima settimana

- **WHEN** il contenuto è stato caricato 17 giorni e 5 ore fa
- **THEN** l'età è `17 giorni fa` e la data non include l'orario

#### Scenario: Mesi

- **WHEN** il contenuto è stato caricato 150 giorni fa
- **THEN** l'età è `4 mesi fa`

#### Scenario: Anni arrotondati per difetto

- **WHEN** il contenuto è stato caricato 104 mesi fa
- **THEN** l'età è `8 anni fa`

#### Scenario: Data nel futuro

- **WHEN** `addedAt` è di qualche secondo nel futuro rispetto all'orologio del bot
- **THEN** l'età è `pochi istanti fa`

### Requirement: Copertura delle serie riconciliata tra librerie

Prima di restituire una copertura stagionale verificata il sistema SHALL selezionare tutte le copie dell'IMDb ID presenti nell'inventario completo valido delle librerie autorizzate, unirvi eventuali candidati rapidi aggiuntivi e leggerne gli episodi. Le copie SHALL essere deduplicate per libreria e ratingKey. Un errore di inventario o di lettura di una copia SHALL produrre unknown senza esporre dati parziali come copertura verificata. La garanzia SHALL rispettare il TTL dell'inventario e il budget esistenti, senza dichiarare freschezza istantanea.

#### Scenario: Titolo diverso in un'altra libreria

- **WHEN** la ricerca rapida trova E01 ed E03 in A e l'inventario trova E02 nella copia B con titolo diverso
- **THEN** il risultato include entrambe le copie e la stagione non presenta buchi

#### Scenario: Errore della ricerca in una libreria

- **WHEN** la ricerca per titolo in B fallisce ma A restituisce un match e l'inventario valido contiene A e B
- **THEN** il controllo legge gli episodi di entrambe e non si ferma al match A

#### Scenario: Inventario indisponibile con match rapido

- **WHEN** la ricerca rapida trova una serie ma non è possibile ottenere un inventario completo valido entro il budget
- **THEN** il risultato è unknown e non alimenta un elenco di episodi mancanti

#### Scenario: Lettura parziale degli episodi

- **WHEN** gli episodi di A sono disponibili ma quelli di B non sono leggibili
- **THEN** il risultato è unknown e non viene memorizzato come present verificato nella cache degli esiti

#### Scenario: Candidato rapido nuovo

- **WHEN** una copia trovata rapidamente non compare ancora nell'inventario valido e un'altra copia vi compare
- **THEN** il controllo legge entrambe senza duplicare ratingKey già presenti

#### Scenario: Conferma stagionale con inventario valido

- **WHEN** una conferma usa skipRecent con inventario ancora valido
- **THEN** vengono riletti gli episodi di tutte le copie note senza obbligare un nuovo caricamento dell'inventario

#### Scenario: Refresh esplicito

- **WHEN** il controllo di una serie richiede forceRefresh e trova un match rapido
- **THEN** il match non evita il rinnovo dell'inventario richiesto
