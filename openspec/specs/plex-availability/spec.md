# plex-availability Specification

## Purpose

Definire il controllo sicuro e puntuale della disponibilità di film e serie nelle librerie Plex autorizzate di Matflix.

## Requirements

### Requirement: Vincolo al server Matflix autorizzato

Il sistema SHALL interrogare Plex esclusivamente tramite l'URL remoto configurato per `Matflix Plex Server` e SHALL verificare che il `machineIdentifier` restituito dal server coincida con quello configurato prima di leggere sezioni o contenuti. Il sistema SHALL NOT scoprire o selezionare automaticamente altri server associati all'account Plex.

#### Scenario: Identità Matflix valida

- **WHEN** il server raggiunto dall'URL configurato restituisce il `machineIdentifier` atteso
- **THEN** il sistema può interrogare esclusivamente le librerie autorizzate di quel server

#### Scenario: Identità server inattesa

- **WHEN** il server raggiunto restituisce un `machineIdentifier` diverso da quello configurato
- **THEN** il sistema non legge alcuna libreria da quel server, registra un errore privo di credenziali e tratta il controllo disponibilità come non riuscito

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

### Requirement: Informazioni per un film presente

Quando un film risulta presente, il sistema SHALL restituire per ogni copia autorizzata il nome della libreria, la data italiana ricavata da `addedAt` nel fuso `Europe/Rome` e una corrispondente età relativa. Il sistema SHALL distinguere `addedAt` dalla data di uscita `originallyAvailableAt`.

#### Scenario: Film presente con data di aggiunta

- **WHEN** un film richiesto è presente nella libreria `Film e Animazione` con un valore `addedAt` valido
- **THEN** il messaggio indica che è già disponibile, mostra `Film e Animazione` e una data nel formato “Aggiunto il 21 dicembre 2024 (… fa)”

#### Scenario: Data di aggiunta assente

- **WHEN** Plex restituisce il film ma non un valore `addedAt` valido
- **THEN** il messaggio dichiara il film presente senza inventare una data

### Requirement: Avanzamento di una serie presente

Quando una serie risulta presente, il sistema SHALL leggere con paginazione completa i suoi episodi e SHALL restituire separatamente per ogni libreria: stagioni regolari disponibili, episodio regolare numericamente più avanzato ordinato per coppia `(parentIndex, index)`, data `addedAt` di quell'episodio ed eventuale numero di episodi speciali con `parentIndex = 0`.

#### Scenario: Serie con più stagioni e speciali

- **WHEN** una serie contiene episodi regolari fino a stagione 3 episodio 4 e due episodi nella stagione 0
- **THEN** il messaggio mostra le stagioni `S01, S02, S03`, “Ultimo episodio caricato: S03E04”, la data di aggiunta di `S03E04` e “Speciali disponibili: 2”

#### Scenario: Episodio precedente aggiunto più recentemente

- **WHEN** `S01E02` è stato aggiunto dopo `S03E04`
- **THEN** il sistema continua a indicare `S03E04` e la data `addedAt` di `S03E04`, perché “ultimo episodio” significa episodio numericamente più avanzato

#### Scenario: Serie presente in più librerie

- **WHEN** lo stesso ID IMDb compare in due librerie serie autorizzate con coperture diverse
- **THEN** il messaggio mostra due blocchi separati senza fondere stagioni o episodi tra le librerie

#### Scenario: Serie con soli speciali

- **WHEN** una serie presente contiene soltanto episodi con `parentIndex = 0`
- **THEN** il messaggio indica che sono disponibili soltanto speciali e non inventa un episodio regolare più avanzato

### Requirement: Paginazione e cache dell'inventario

Il sistema SHALL paginare tutte le risposte Plex che possono essere parziali, inclusi inventario di sezione ed episodi, e SHALL memorizzare in cache per un intervallo configurato o definito dall'applicazione l'inventario IMDb delle librerie. Il dettaglio episodi SHALL essere richiesto soltanto per una serie già individuata nell'inventario.

#### Scenario: Serie con più di venti episodi

- **WHEN** l'endpoint `grandchildren` indica che esistono più episodi di quelli contenuti nella prima pagina
- **THEN** il sistema richiede le pagine successive prima di calcolare stagioni ed episodio più avanzato

#### Scenario: Cache non scaduta

- **WHEN** arriva un nuovo controllo mentre l'inventario in memoria è ancora valido
- **THEN** il sistema riutilizza l'inventario senza scaricare nuovamente tutte le librerie

### Requirement: Degrado sicuro in caso di errore Plex

Il controllo disponibilità SHALL distinguere tra `presente`, `assente` e `sconosciuto`. Timeout, errori di rete, risposte non valide, autenticazione fallita e identità server inattesa SHALL produrre `sconosciuto`; il token Plex SHALL essere inviato soltanto tramite header e SHALL NOT apparire nei log o nei messaggi Telegram.

#### Scenario: Plex non raggiungibile

- **WHEN** il controllo termina con timeout o errore di rete
- **THEN** il bot continua il normale flusso di richiesta senza affermare che il contenuto è assente

#### Scenario: Token non valido

- **WHEN** Plex risponde con errore di autenticazione
- **THEN** il bot non espone il token, registra soltanto informazioni diagnostiche sicure e continua il normale flusso di richiesta
