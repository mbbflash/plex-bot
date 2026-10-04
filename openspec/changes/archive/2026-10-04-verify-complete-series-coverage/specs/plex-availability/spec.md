## ADDED Requirements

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

## MODIFIED Requirements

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
