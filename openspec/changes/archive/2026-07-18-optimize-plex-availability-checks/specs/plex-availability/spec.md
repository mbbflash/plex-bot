## ADDED Requirements

### Requirement: Ricerca rapida con verifica IMDb esatta

Prima di ricaricare l'inventario completo, il sistema SHALL cercare il titolo fornito dall'utente separatamente in ogni libreria autorizzata del tipo richiesto e SHALL richiedere i GUID esterni dei candidati. Il sistema SHALL dichiarare un contenuto presente soltanto quando almeno un candidato espone l'IMDb ID risolto, normalizzato nei formati moderno o legacy; il titolo da solo SHALL NOT produrre un match positivo.

#### Scenario: Candidato esatto trovato rapidamente

- **WHEN** la ricerca per titolo in una libreria autorizzata restituisce più candidati e uno espone l'IMDb ID risolto
- **THEN** il sistema dichiara il contenuto presente usando esclusivamente il candidato con IMDb ID esatto senza caricare l'inventario completo

#### Scenario: Titolo omonimo con IMDb diverso

- **WHEN** la ricerca rapida restituisce un titolo testualmente uguale ma con un IMDb ID diverso
- **THEN** il sistema non dichiara il contenuto presente sulla base del titolo

#### Scenario: Ricerca confinata alla whitelist

- **WHEN** viene eseguita la ricerca rapida per un film o una serie
- **THEN** il sistema interroga soltanto le section ID autorizzate per quel tipo e non usa una ricerca globale su librerie escluse

### Requirement: Fallback autorevole per l'assenza

L'assenza di un match nella ricerca rapida SHALL NOT essere considerata prova che il contenuto sia assente. Quando nessun candidato espone l'IMDb ID esatto, il sistema SHALL consultare un inventario completo ancora valido oppure SHALL tentare di aggiornarlo entro il budget complessivo del controllo.

#### Scenario: Titolo localizzato diversamente su Plex

- **WHEN** la ricerca rapida non trova il contenuto perché il titolo Plex differisce dal testo dell'utente ma l'inventario contiene lo stesso IMDb ID
- **THEN** il fallback trova il match e il sistema dichiara il contenuto presente

#### Scenario: Nessun match anche nell'inventario

- **WHEN** la ricerca rapida non trova un IMDb ID esatto e l'inventario completo valido non contiene quell'ID
- **THEN** il sistema restituisce `absent`

## MODIFIED Requirements

### Requirement: Paginazione e cache dell'inventario

Il sistema SHALL paginare tutte le risposte Plex che possono essere parziali, inclusi inventario di sezione, candidati della ricerca rapida ed episodi. Il sistema SHALL memorizzare in cache per un intervallo definito dall'applicazione l'inventario IMDb completo e gli esiti recenti dei controlli; il dettaglio episodi SHALL essere richiesto soltanto per una serie già individuata. Le cache in memoria SHALL essere trattate come ottimizzazioni best-effort del singolo processo e la correttezza SHALL NOT dipendere dalla loro sopravvivenza tra invocazioni serverless.

#### Scenario: Serie con più di una pagina di episodi

- **WHEN** l'endpoint `grandchildren` indica che esistono più episodi di quelli contenuti nella prima pagina
- **THEN** il sistema richiede le pagine successive prima di calcolare stagioni ed episodio più avanzato

#### Scenario: Cache inventario non scaduta

- **WHEN** la ricerca rapida non produce un match e l'inventario in memoria è ancora valido
- **THEN** il sistema riutilizza l'inventario senza scaricare nuovamente tutte le librerie

#### Scenario: Invocazione in un nuovo container

- **WHEN** una richiesta viene gestita da un processo che non possiede la cache di un processo precedente
- **THEN** il sistema esegue normalmente il controllo con ricerca rapida e fallback senza assumere che la cache condivisa esista

### Requirement: Degrado sicuro in caso di errore Plex

Il controllo disponibilità SHALL distinguere tra `present`, `absent` e `unknown`. L'intera operazione SHALL rispettare un budget massimo di cinque secondi, comprensivo di ricerca rapida, fallback, paginazione e dettagli necessari all'esito. Timeout, errori di rete o HTTP, risposte non valide, autenticazione fallita e identità server inattesa SHALL produrre `unknown`; il token Plex SHALL essere inviato soltanto tramite header e SHALL NOT apparire nei log o nei messaggi Telegram.

Dopo un esito `unknown`, il processo SHALL memorizzare il fallimento per sessanta secondi e SHALL restituire immediatamente `unknown` ai controlli successivi nello stesso processo senza interrogare nuovamente Plex. Un controllo riuscito successivo SHALL rimuovere lo stato di fallimento. Questa memoria SHALL essere best-effort e locale al processo serverless.

#### Scenario: Plex non raggiungibile

- **WHEN** il controllo supera il budget complessivo o termina con un errore di rete
- **THEN** il sistema restituisce `unknown` entro cinque secondi e non afferma che il contenuto sia assente

#### Scenario: Nuovo controllo durante il cooldown

- **WHEN** un controllo viene richiesto nello stesso processo entro sessanta secondi da un esito `unknown`
- **THEN** il sistema restituisce immediatamente `unknown` senza effettuare richieste HTTP verso Plex

#### Scenario: Token o configurazione non validi

- **WHEN** Plex rifiuta l'autenticazione o l'identità o le librerie configurate non risultano valide
- **THEN** il sistema registra soltanto diagnostica sicura, restituisce `unknown` e non espone credenziali o dettagli infrastrutturali all'utente
