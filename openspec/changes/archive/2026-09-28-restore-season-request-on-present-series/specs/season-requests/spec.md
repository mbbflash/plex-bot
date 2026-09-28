## MODIFIED Requirements

### Requirement: Selezione di una stagione per una serie

Dopo aver risolto una serie tramite IMDb, il bot SHALL offrire un'opzione per richiedere una stagione specifica. L'opzione SHALL essere disponibile in due punti:

- sulla scheda di conferma della serie;
- sull'esito "già disponibile", mostrato quando la conferma dell'intera serie trova la serie presente su Plex.

Sull'esito "già disponibile" il bot SHALL offrire, oltre a "🔎 Fai una nuova richiesta":

- il pulsante "📺 Altra stagione";
- il pulsante "🔄 Nuovi episodi Sxx", quando Plex contiene almeno una stagione regolare. `Sxx` è la stagione regolare numericamente più alta presente in qualsiasi libreria.

"🔄 Nuovi episodi Sxx" SHALL portare direttamente alla conferma stagionale per quella stagione, senza richiedere l'inserimento del numero.

Il prompt iniziale e ogni prompt riproposto dopo un input invalido SHALL mostrare il link IMDb italiano assoluto del titolo. Il sistema SHALL accettare una stagione espressa come intero non negativo, inclusa `0` per gli speciali, e SHALL normalizzarla prima della conferma. Il sistema SHALL ricavare l'IMDb ID dalla risposta al prompt senza dipendere dalla variante testuale dell'URL.

#### Scenario: Serie già presente

- **WHEN** l'utente conferma l'intera serie e Plex la trova con stagioni regolari fino a `S01`
- **THEN** il messaggio "già disponibile" include i pulsanti "🔄 Nuovi episodi S01", "📺 Altra stagione" e "🔎 Fai una nuova richiesta" e non inoltra una richiesta dell'intera serie

#### Scenario: Ultima stagione su più librerie

- **WHEN** la serie è presente in una libreria fino a `S02` e in un'altra fino a `S03`
- **THEN** la scorciatoia è "🔄 Nuovi episodi S03"

#### Scenario: Serie presente con soli speciali

- **WHEN** la serie è presente su Plex ma contiene soltanto episodi con `parentIndex = 0`
- **THEN** l'esito non include "🔄 Nuovi episodi" e include "📺 Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Scorciatoia sull'ultima stagione

- **WHEN** l'utente preme "🔄 Nuovi episodi S01" e Plex contiene la stagione 1 fino a `S01E05`
- **THEN** il bot rimuove i pulsanti dal messaggio d'origine e mostra la conferma stagionale con la copertura `S01E05`, "✅ Richiedi/aggiorna S01" e "✏️ Cambia stagione", senza chiedere il numero di stagione

#### Scenario: Altra stagione

- **WHEN** l'utente preme "📺 Altra stagione" sull'esito "già disponibile"
- **THEN** il bot mostra il prompt stagionale con il link IMDb italiano del titolo

#### Scenario: Film già presente

- **WHEN** l'utente conferma un film già presente su Plex
- **THEN** l'esito include soltanto il pulsante "🔎 Fai una nuova richiesta"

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

## ADDED Requirements

### Requirement: Riferimento al log già soddisfatto nel flusso stagionale

Quando l'esito "già disponibile" di una serie è stato registrato nel canale di log, il bot SHALL associare ai pulsanti "🔄 Nuovi episodi" e "📺 Altra stagione" l'id del messaggio di log.

Il bot SHALL propagare quel riferimento lungo tutto il flusso stagionale:

- nel testo del prompt stagionale;
- nella conferma "✅ Richiedi/aggiorna Sxx";
- in "✏️ Cambia stagione";
- nel prompt riproposto dopo un input invalido.

Ogni `callback_data` SHALL restare entro i 64 byte ammessi da Telegram. Pulsanti e prompt privi di riferimento SHALL continuare a funzionare; in quel caso il bot non ritira alcun log.

#### Scenario: Riferimento propagato tramite Altra stagione

- **WHEN** l'utente preme "📺 Altra stagione" su un esito il cui log ha id `4321`, risponde `2` al prompt, poi preme "✏️ Cambia stagione" e risponde `3`
- **THEN** la conferma finale per `S03` porta ancora il riferimento `4321`

#### Scenario: Log non registrato

- **WHEN** la pubblicazione nel canale di log dell'esito "già disponibile" fallisce
- **THEN** l'esito mostra comunque i pulsanti stagionali, privi di riferimento

#### Scenario: Pulsante legacy senza riferimento

- **WHEN** l'utente preme un pulsante `season:start:tt1234567` o `series-season:tt1234567:3` generato prima del rilascio
- **THEN** il flusso stagionale funziona come prima e nessun log viene ritirato

#### Scenario: Lunghezza massima dei callback

- **WHEN** l'IMDb ID ha 10 cifre, la stagione 4 cifre e l'id del messaggio di log 11 cifre
- **THEN** ogni `callback_data` generato resta entro 64 byte
