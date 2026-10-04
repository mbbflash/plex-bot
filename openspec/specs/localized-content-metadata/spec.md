# localized-content-metadata Specification

## Purpose

Definire i link IMDb italiani e l'arricchimento opzionale dei contenuti tramite IMDb, mantenendo identità canonica e flussi richieste utilizzabili quando i metadati non sono disponibili.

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

### Requirement: Fallback non bloccante dei metadati

L'indisponibilità di `imdbFind`, una risposta invalida, un timeout o metadati incompleti SHALL NOT impedire ricerca, verifica Plex, creazione, accodamento o consultazione delle richieste. Il sistema SHALL ricadere sul solo link IMDb quando non dispone di un titolo utilizzabile e SHALL omettere l'anno quando non è valido.

#### Scenario: IMDb non disponibile

- **WHEN** il lookup `imdbFind` fallisce o supera il timeout
- **THEN** il flusso richieste continua e l'interfaccia usa il link IMDb senza mostrare dettagli tecnici

#### Scenario: Titolo assente

- **WHEN** `imdbFind` restituisce l'IMDb ID ma non un titolo utilizzabile
- **THEN** il sistema non inventa un titolo e mostra il link IMDb come fallback

#### Scenario: Anno non valido

- **WHEN** l'anno IMDb è assente o non contiene un anno valido
- **THEN** il sistema omette l'anno senza rifiutare titolo, tipo o richiesta

### Requirement: Metadati IMDb tramite IMDb ID

Il sistema SHALL usare esclusivamente il provider `imdbFind` per risolvere un IMDb ID in metadati del contenuto e SHALL NOT interrogare TMDB o Cinemeta. SHALL normalizzare titolo, anno e tipo in un contratto indipendente dalla risposta del provider e SHALL accettare che il titolo restituito non sia in italiano.

#### Scenario: Film disponibile tramite IMDb ID

- **WHEN** `imdbFind` restituisce per l'IMDb ID richiesto un film con titolo e anno validi
- **THEN** il sistema restituisce il titolo IMDb, l'anno e il tipo `movie`

#### Scenario: Serie disponibile tramite IMDb ID

- **WHEN** `imdbFind` restituisce per l'IMDb ID richiesto una serie con titolo e anno validi
- **THEN** il sistema restituisce il titolo IMDb, l'anno e il tipo `series`

#### Scenario: Titolo inglese per ricerca italiana

- **WHEN** una ricerca espressa in italiano risolve un IMDb ID il cui risultato `imdbFind` usa un titolo inglese
- **THEN** il sistema considera valido il titolo inglese e lo può mostrare in `/richieste`

#### Scenario: Risultato di tipo incompatibile

- **WHEN** `imdbFind` restituisce un risultato incompatibile con il tipo film o serie richiesto
- **THEN** il sistema considera i metadati non disponibili e non associa dati di un altro tipo di contenuto
