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

Il titolo usato per la ricerca rapida SHALL essere quello della scheda confermata. Il sistema SHALL NOT effettuare richieste di rete per ottenere il titolo durante un controllo di disponibilità; quando il titolo non è disponibile, il sistema SHALL omettere la ricerca rapida e SHALL procedere direttamente con l'inventario.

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

#### Scenario: Titolo della scheda confermata

- **WHEN** l'utente conferma una serie e la scheda ne riporta il titolo
- **THEN** il controllo esegue la ricerca rapida con quel titolo prima di consultare l'inventario

#### Scenario: Titolo non disponibile

- **WHEN** un controllo avviene senza il titolo del contenuto, come nel giro periodico
- **THEN** il sistema non lo cerca altrove e procede con l'inventario completo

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

Quando un film risulta presente, il sistema SHALL restituire per ogni copia trovata il nome della libreria e la data di aggiunta ricavata da `addedAt`, distinta dalla data di uscita. Il percorso rapido SHALL NOT essere presentato come elenco esaustivo delle copie.

#### Scenario: Film in due librerie

- **WHEN** l'inventario contiene due copie del film
- **THEN** il risultato riporta entrambe con la propria data

#### Scenario: Data di aggiunta assente

- **WHEN** Plex restituisce il film ma non un valore `addedAt` valido
- **THEN** il film è presente e la data resta assente

### Requirement: Avanzamento di una serie presente

Il sistema SHALL leggere con paginazione completa gli episodi di tutte le copie note e SHALL restituire separatamente per ogni copia le stagioni regolari, l'elenco ordinato e senza duplicati degli episodi numerati, l'episodio più avanzato con la sua data `addedAt` e il numero di speciali. L'episodio più avanzato SHALL essere quello con la coppia `(parentIndex, index)` maggiore, non l'ultimo caricato.

#### Scenario: Episodio precedente aggiunto più recentemente

- **WHEN** `S01E02` è stato aggiunto dopo `S03E04`
- **THEN** l'episodio più avanzato resta `S03E04` con la propria data

#### Scenario: Serie con soli speciali

- **WHEN** una serie contiene soltanto episodi con `parentIndex = 0`
- **THEN** il risultato riporta gli speciali senza un episodio regolare più avanzato

#### Scenario: Indici degli episodi di una stagione

- **WHEN** la stagione 3 contiene episodi con `index` 1, 2, 3, 5 e un duplicato di 2
- **THEN** l'avanzamento della stagione riporta `[1, 2, 3, 5]`

### Requirement: Paginazione e inventario salvato

Il sistema SHALL paginare tutte le risposte Plex che possono essere parziali. L'inventario delle librerie autorizzate SHALL essere riletto ogni trenta minuti e SHALL essere salvato, così da sopravvivere a un riavvio, per al massimo 24 ore. Un inventario salvato da un altro server o con altre librerie SHALL NOT essere usato. Se ha più di 40 minuti SHALL essere usato subito e riletto in background.

L'aggiornamento SHALL avere un budget proprio di 25 secondi, indipendente dal controllo che lo avvia. SHALL esserci al massimo un aggiornamento in corso, e i controlli che ne hanno bisogno SHALL attendere lo stesso entro il proprio budget. Un aggiornamento fallito SHALL NOT sostituire l'inventario valido.

#### Scenario: Riavvio del processo

- **WHEN** il processo riparte e l'inventario salvato è ancora valido
- **THEN** il controllo lo usa senza scaricare di nuovo le librerie

#### Scenario: Librerie cambiate

- **WHEN** la configurazione indica altre librerie rispetto a quelle dell'inventario salvato
- **THEN** l'inventario viene ignorato e riletto

#### Scenario: Più di una pagina

- **WHEN** Plex indica altri elementi oltre alla prima pagina
- **THEN** il sistema legge anche le pagine successive prima di dare un esito

#### Scenario: Aggiornamento più lento del controllo

- **WHEN** il budget del controllo scade mentre l'aggiornamento è in corso
- **THEN** il controllo restituisce `unknown` e l'aggiornamento prosegue per i controlli successivi

#### Scenario: Controlli concorrenti

- **WHEN** un secondo controllo ha bisogno dell'inventario durante un aggiornamento
- **THEN** attende lo stesso aggiornamento senza avviarne un altro

### Requirement: Degrado sicuro in caso di errore Plex

Il controllo disponibilità SHALL distinguere tra `present`, `absent` e `unknown`. L'intera operazione SHALL rispettare un budget massimo di otto secondi, comprensivo di ricerca rapida, attesa del fallback, paginazione e dettagli necessari all'esito. Timeout, errori di rete o HTTP, risposte non valide, autenticazione fallita e identità server inattesa SHALL produrre `unknown`; il token Plex SHALL essere inviato soltanto tramite header e SHALL NOT apparire nei log o nei messaggi Telegram.

Dopo un esito `unknown`, il processo SHALL memorizzare il fallimento per un intervallo che dipende dalla causa, e durante quell'intervallo SHALL restituire immediatamente `unknown` ai controlli successivi nello stesso processo, senza interrogare nuovamente Plex:

- sessanta secondi per errori di rete o HTTP, risposte non valide, autenticazione fallita, identità server inattesa e librerie non valide;
- quindici secondi per la scadenza del budget, quando nessun aggiornamento dell'inventario è in corso;
- nessun intervallo per la scadenza del budget mentre un aggiornamento dell'inventario è ancora in corso: i controlli successivi SHALL attendere quell'aggiornamento.

Un titolo che non si lascia leggere mentre il server risponde SHALL produrre `unknown` soltanto per quel titolo, senza fermare gli altri controlli.

Un controllo riuscito successivo, o un aggiornamento dell'inventario riuscito, SHALL rimuovere lo stato di fallimento. Questa memoria SHALL essere best-effort e locale all’istanza.

Ogni controllo SHALL produrre un evento diagnostico con percorso, esito, durata, eventuale causa e l'indicazione se ha atteso un aggiornamento dell'inventario. Ogni aggiornamento dell'inventario SHALL produrre un evento diagnostico con durata ed esito. Gli eventi SHALL NOT contenere token, URL o altre credenziali.

#### Scenario: Plex non raggiungibile

- **WHEN** il controllo supera il budget complessivo o termina con un errore di rete
- **THEN** il sistema restituisce `unknown` entro otto secondi e non afferma che il contenuto sia assente

#### Scenario: Primo controllo dopo un riavvio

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

### Requirement: Da quando un titolo è su Plex

Il bot SHALL dire da quanto un titolo è su Plex usando la data della copia più vecchia. Entro trenta giorni SHALL indicare i giorni, poi il mese e l'anno. Date mancanti, future o precedenti alla nascita di Plex SHALL essere omesse.

#### Scenario: Film recente

- **WHEN** il film è stato aggiunto dodici giorni fa
- **THEN** il messaggio dice "da 12 giorni"

#### Scenario: Film aggiunto da tempo

- **WHEN** il film è stato aggiunto nel marzo 2024
- **THEN** il messaggio dice "da marzo 2024"

#### Scenario: Data non credibile

- **WHEN** Plex riporta una data del 1970
- **THEN** il messaggio dice che il film c'è già, senza una data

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
