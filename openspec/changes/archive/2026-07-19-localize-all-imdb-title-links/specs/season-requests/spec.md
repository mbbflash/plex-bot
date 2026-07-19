## MODIFIED Requirements

### Requirement: Selezione di una stagione per una serie

Il bot SHALL offrire un'opzione per richiedere una stagione specifica dopo aver risolto una serie tramite IMDb. L'opzione SHALL essere disponibile quando la serie è assente, quando la disponibilità Plex è sconosciuta e quando una o più stagioni della serie sono già presenti. Il prompt iniziale e ogni prompt riproposto dopo un input invalido SHALL mostrare il link IMDb italiano assoluto del titolo. Il sistema SHALL accettare una stagione espressa come intero non negativo, inclusa `0` per gli speciali, SHALL normalizzarla prima della conferma e SHALL ricavare l'IMDb ID dalla risposta al prompt senza dipendere dalla variante testuale dell'URL.

#### Scenario: Serie già presente

- **WHEN** Plex trova la serie e mostra le stagioni già disponibili
- **THEN** il messaggio include l'opzione “Richiedi una stagione” senza offrire una richiesta dell'intera serie

#### Scenario: Serie completamente assente

- **WHEN** Plex non trova la serie
- **THEN** il bot consente all'utente di scegliere tra la richiesta dell'intera serie e quella di una stagione specifica

#### Scenario: Prompt di selezione localizzato

- **WHEN** l'utente avvia la selezione di una stagione per `tt1234567`
- **THEN** il prompt mostra `https://www.imdb.com/it/title/tt1234567/`

#### Scenario: Stagione speciale

- **WHEN** l'utente inserisce `0` o `S00` nel prompt della stagione
- **THEN** il bot normalizza il valore a `season = 0` e presenta la conferma per `S00`

#### Scenario: Numero di stagione non valido

- **WHEN** l'utente risponde con un valore negativo, decimale o che non identifica senza ambiguità una stagione
- **THEN** il bot non crea richieste e ripropone un prompt che mantiene il link IMDb italiano

#### Scenario: Risposta a un prompt precedente al rilascio

- **WHEN** l'utente risponde a un prompt stagionale legacy ancora presente nella chat e il prompt contiene un IMDb ID valido
- **THEN** il bot ricava lo stesso IMDb ID e continua il flusso senza richiedere una nuova ricerca

### Requirement: Presentazione coerente della stagione

Il sistema SHALL formattare una stagione salvata come numero usando il codice `Sxx` nei messaggi utente e amministrativi. Il messaggio del canale di log SHALL contenere il link IMDb italiano assoluto e una riga separata con la stagione, affinché la chiusura amministrativa possa ricostruire la chiave completa.

#### Scenario: Log di una richiesta stagionale

- **WHEN** viene creata una richiesta con IMDb ID `tt1234567` e `season = 3`
- **THEN** il log contiene `Richiede: https://www.imdb.com/it/title/tt1234567/` e `Stagione: S03` su righe distinte

#### Scenario: Notifica di completamento

- **WHEN** l'admin completa una richiesta per `season = 3`
- **THEN** ogni utente in attesa riceve una notifica che identifica `S03` e collega la richiesta all'URL IMDb italiano
