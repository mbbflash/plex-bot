## ADDED Requirements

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

### Requirement: Provenienza dei metadati persistiti

Il sistema SHALL marcare i metadati acquisiti tramite `imdbFind` con `metadata_source = imdb` e SHALL registrare il momento di acquisizione. Una riga priva della provenienza IMDb SHALL restare leggibile e SHALL poter essere sostituita progressivamente con metadati IMDb senza cambiare la sua identità o il suo stato.

#### Scenario: Persistenza di metadati IMDb

- **WHEN** il lookup IMDb restituisce titolo, anno e tipo validi per una richiesta
- **THEN** il sistema persiste i valori insieme a `metadata_source = imdb` e al timestamp di acquisizione

#### Scenario: Riga con provenienza legacy

- **WHEN** una riga contiene metadati ma non contiene `metadata_source = imdb`
- **THEN** il sistema la considera idonea a un successivo arricchimento IMDb senza cancellare preventivamente la richiesta

## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: Metadati italiani tramite IMDb ID

**Reason**: TMDB viene eliminato; `imdbFind` fornisce titolo e anno senza garanzia di localizzazione italiana.

**Migration**: Sostituire il lookup TMDB con il lookup diretto `imdbFind` per IMDb ID e mantenere il link IMDb italiano come fallback.

### Requirement: Credenziali e richieste TMDB sicure

**Reason**: Il bot non effettuerà più richieste TMDB e non dovrà possedere credenziali TMDB.

**Migration**: Rimuovere `TMDB_API_TOKEN` e `TMDB_DEV_API_TOKEN` dalla configurazione locale, Serverless e GitHub Actions.

### Requirement: Attribuzione TMDB

**Reason**: Il bot non userà più TMDB; la sezione `/crediti` viene rimossa integralmente su richiesta del proprietario.

**Migration**: Eliminare comando, callback, modulo, logo, pulsanti e registrazione Telegram relativi ai crediti.

### Requirement: Freschezza dei dati TMDB persistiti

**Reason**: Il limite di conservazione e il refresh periodico erano specifici dell'integrazione TMDB rimossa.

**Migration**: Trattare i metadati IMDb come dati fill-once marcati con la loro provenienza; le righe legacy vengono sostituite progressivamente quando il lookup IMDb riesce.
