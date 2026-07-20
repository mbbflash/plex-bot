# localized-content-metadata Specification

## Purpose

TBD - created by archiving change improve-request-history-ux. Update Purpose after archive.

## Requirements

### Requirement: Link IMDb localizzati e identità canonica

Il sistema SHALL usare l'IMDb ID `tt...` come identità canonica del contenuto e SHALL generare per la presentazione il link assoluto `https://www.imdb.com/it/title/<imdb-id>/`. Ogni messaggio inviato a un utente o al canale amministrativo che presenta il link IMDb di un titolo SHALL usare questa variante italiana, inclusi conferme, prompt, retry, cronologia, notifiche e messaggi amministrativi. La localizzazione del link SHALL NOT modificare la chiave usata per persistere o deduplicare le righe nuove o storiche. I collegamenti alla homepage generale di IMDb che non identificano un titolo SHALL NOT essere soggetti a questo requisito.

#### Scenario: Generazione del link italiano

- **WHEN** il sistema deve mostrare il contenuto con IMDb ID `tt33764258`
- **THEN** genera `https://www.imdb.com/it/title/tt33764258/`

#### Scenario: Prompt utente con link di un titolo

- **WHEN** il bot invia un prompt che identifica il titolo IMDb `tt33764258`
- **THEN** il messaggio contiene `https://www.imdb.com/it/title/tt33764258/` e non presenta `imdb.com/title/tt33764258` come URL legacy

#### Scenario: Messaggio nel canale amministrativo

- **WHEN** il bot crea o rigenera il messaggio amministrativo per l'IMDb ID `tt33764258`
- **THEN** il campo `Richiede` mostra `https://www.imdb.com/it/title/tt33764258/`

#### Scenario: Deduplicazione con una riga storica

- **WHEN** una nuova interazione usa il link italiano per un IMDb ID già salvato come `imdb.com/title/<imdb-id>`
- **THEN** il sistema riconosce la stessa identità canonica e non crea un duplicato a causa della variante dell'URL

#### Scenario: Persistenza retrocompatibile

- **WHEN** una nuova richiesta viene salvata sullo Sheet
- **THEN** la chiave `id` mantiene il formato interno previsto senza essere modificata dalla variante italiana mostrata nei messaggi

### Requirement: Metadati italiani tramite IMDb ID

Il sistema SHALL richiedere a TMDB i metadati del singolo contenuto tramite IMDb ID, `external_source=imdb_id` e lingua `it-IT`. SHALL selezionare il risultato coerente con il tipo film o serie e SHALL normalizzare titolo, anno e tipo in un contratto indipendente dalla risposta HTTP di TMDB.

#### Scenario: Film localizzato disponibile

- **WHEN** TMDB restituisce un risultato film italiano per l'IMDb ID richiesto
- **THEN** il sistema restituisce il titolo localizzato, l'anno derivato dalla data di uscita e il tipo `movie`

#### Scenario: Serie localizzata disponibile

- **WHEN** TMDB restituisce un risultato serie italiano per l'IMDb ID richiesto
- **THEN** il sistema restituisce il nome localizzato, l'anno derivato dalla prima messa in onda e il tipo `series`

#### Scenario: Risultato di tipo incompatibile

- **WHEN** TMDB restituisce soltanto risultati di tipo diverso da quello richiesto
- **THEN** il sistema considera i metadati non disponibili e non associa dati di un altro contenuto

### Requirement: Fallback non bloccante dei metadati

L'indisponibilità di TMDB, una risposta invalida, un timeout o metadati incompleti SHALL NOT impedire ricerca, verifica Plex, creazione, accodamento o consultazione delle richieste. Il sistema SHALL usare il titolo originale quando quello italiano è assente e SHALL ricadere sul solo link IMDb quando non dispone di un titolo utilizzabile; SHALL omettere l'anno quando non è valido.

#### Scenario: Titolo italiano assente

- **WHEN** TMDB restituisce un risultato coerente senza titolo italiano ma con titolo originale
- **THEN** il sistema usa il titolo originale e conserva l'anno valido disponibile

#### Scenario: TMDB non disponibile

- **WHEN** il lookup TMDB fallisce o supera il timeout
- **THEN** il flusso richieste continua e l'interfaccia usa il link IMDb senza mostrare dettagli tecnici o segreti

#### Scenario: Anno non valido

- **WHEN** la data TMDB è assente o non contiene un anno valido
- **THEN** il sistema omette l'anno senza rifiutare gli altri metadati

### Requirement: Credenziali e richieste TMDB sicure

Il sistema SHALL leggere il token TMDB dall'ambiente, SHALL inviarlo soltanto nell'header di autorizzazione verso l'host TMDB configurato nel codice e SHALL NOT includerlo in URL, messaggi Telegram, record persistiti o errori. La produzione SHALL richiedere il token; lo sviluppo SHALL poter disabilitare l'arricchimento quando il token development è assente.

#### Scenario: Produzione senza token

- **WHEN** l'applicazione si avvia in produzione senza `TMDB_API_TOKEN`
- **THEN** l'avvio fallisce indicando soltanto il nome della variabile mancante

#### Scenario: Sviluppo senza token

- **WHEN** l'applicazione si avvia in sviluppo senza `TMDB_DEV_API_TOKEN`
- **THEN** il bot resta utilizzabile con l'arricchimento TMDB disabilitato

### Requirement: Attribuzione TMDB

Il bot SHALL offrire una sezione crediti accessibile all'utente che mostri un logo TMDB approvato, un collegamento a TMDB e l'avviso di attribuzione richiesto, chiarendo che il prodotto usa l'API TMDB ma non è approvato o certificato da TMDB.

#### Scenario: Consultazione dei crediti

- **WHEN** l'utente apre i crediti del bot
- **THEN** riceve il logo approvato, il collegamento a TMDB e l'avviso di attribuzione

### Requirement: Freschezza dei dati TMDB persistiti

Il sistema SHALL registrare quando i metadati TMDB vengono acquisiti e SHALL aggiornarli prima che superino il periodo massimo di conservazione consentito dai termini TMDB. Metadati oltre tale periodo SHALL NOT essere mostrati come dati TMDB validi finché non vengono aggiornati; in caso di refresh non riuscito il sistema SHALL usare il link IMDb come fallback.

#### Scenario: Metadati ancora recenti

- **WHEN** `/richieste` incontra metadati acquisiti entro il periodo di conservazione consentito
- **THEN** li mostra senza richiedere obbligatoriamente un nuovo lookup

#### Scenario: Metadati scaduti aggiornati

- **WHEN** `/richieste` incontra metadati oltre il periodo consentito e TMDB risponde correttamente
- **THEN** sostituisce titolo, anno, tipo e timestamp di acquisizione con i valori aggiornati

#### Scenario: Metadati scaduti non aggiornabili

- **WHEN** i metadati hanno superato il periodo consentito e il refresh TMDB fallisce
- **THEN** il bot non mostra quei metadati come correnti e visualizza la richiesta mediante il link IMDb
