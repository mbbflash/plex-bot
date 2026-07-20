## MODIFIED Requirements

### Requirement: Feedback durante la verifica

Quando l'utente invia il titolo di un film o di una serie, il bot SHALL inviare immediatamente un messaggio che comunica la ricerca del titolo. Quel messaggio SHALL restare visibile nello storico. Al termine della sola risoluzione IMDb il bot SHALL inviare un nuovo messaggio di conferma. In questa fase il bot SHALL NOT verificare la disponibilità su Plex e SHALL NOT mostrare dettagli di disponibilità né avvisi di verifica non riuscita.

#### Scenario: Ricerca senza verifica Plex

- **WHEN** la ricerca IMDb risolve un risultato
- **THEN** l'utente vede prima il messaggio di avanzamento e poi la scheda di conferma come nuovo messaggio, senza alcun controllo Plex in questa fase, conservando entrambi nello storico

#### Scenario: Conferma della richiesta

- **WHEN** l'utente preme il pulsante "Richiedi" sul messaggio di conferma
- **THEN** il bot conserva il testo della conferma, ne disattiva la tastiera inline e invia come nuovi messaggi lo stato di inoltro e il risultato finale

### Requirement: Comunicazione esplicita dell'esito sconosciuto

Quando Plex restituisce `unknown`, il bot SHALL informare l'utente in linguaggio non tecnico che la disponibilità non è stata verificata e che la richiesta può comunque proseguire. Poiché il controllo avviene soltanto alla conferma, l'avviso SHALL comparire insieme al risultato dell'inoltro e SHALL NOT essere anticipato alla ricerca. Il messaggio SHALL NOT esporre la ragione tecnica, credenziali, URL o configurazione; la creazione e la deduplicazione sullo Sheet SHALL restare fail-open.

#### Scenario: Richiesta creata senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e non esiste una richiesta aperta
- **THEN** il bot crea la richiesta e conferma sia l'inoltro sia il fatto che la disponibilità Plex non è stata verificata

#### Scenario: Accodamento senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e viene aggiunto a una richiesta aperta
- **THEN** il bot conferma l'accodamento e ricorda che la disponibilità Plex non è stata verificata

### Requirement: Conferma mediante anteprima IMDb italiana

Dopo la risoluzione del singolo risultato, il bot SHALL mostrare la domanda di conferma e il solo link IMDb italiano assoluto, mantenendo abilitata l'anteprima Telegram del link, indipendentemente dalla disponibilità Plex (non verificata in questa fase). Il testo SHALL NOT duplicare titolo, anno, genere o copertina già presentati dall'anteprima.

#### Scenario: Risultato confermabile

- **WHEN** la ricerca risolve l'IMDb ID `tt33764258`
- **THEN** il bot mostra la domanda di conferma, `https://www.imdb.com/it/title/tt33764258/`, l'anteprima Telegram e i pulsanti per richiedere o cercare di nuovo, senza controllare Plex

#### Scenario: Anteprima non disponibile

- **WHEN** Telegram non riesce a generare l'anteprima del link
- **THEN** il link italiano resta visibile e utilizzabile senza richiedere al bot di duplicarne i metadati

## REMOVED Requirements

### Requirement: Doppio controllo prima della creazione

**Reason**: Con l'Opzione A il controllo Plex avviene una sola volta, alla conferma; non esiste più un pre-controllo alla ricerca da riutilizzare, quindi il "doppio controllo" e la logica di riuso di un esito recente nello stesso processo non si applicano più.

**Migration**: Il comportamento alla conferma è ora definito dal requisito «Controllo Plex alla conferma». La regola per cui un contenuto presente non crea né modifica righe resta invariata; cambia solo che il controllo non è più anticipato alla ricerca.

## ADDED Requirements

### Requirement: Controllo Plex alla conferma

Il bot SHALL controllare la disponibilità Plex soltanto quando l'utente conferma la richiesta, non alla ricerca. Il controllo SHALL avvenire una sola volta per conferma, entro il budget complessivo. Se il controllo restituisce `present` per una richiesta dell'intero contenuto (`season` vuota), il bot SHALL mostrare i dettagli di disponibilità e SHALL NOT creare né modificare una richiesta aperta sul Google Sheet. Se restituisce `unknown`, il bot SHALL informare l'utente e proseguire fail-open.

#### Scenario: Presente alla conferma

- **WHEN** l'utente preme "Richiedi" e il controllo Plex alla conferma restituisce `present` per l'intero contenuto
- **THEN** il bot mostra i dettagli di disponibilità e non crea né accoda una richiesta aperta

#### Scenario: Assente alla conferma

- **WHEN** l'utente preme "Richiedi" e il controllo Plex alla conferma restituisce `absent`
- **THEN** il bot procede con deduplicazione e creazione o accodamento della richiesta

#### Scenario: Nessun controllo alla ricerca

- **WHEN** la ricerca IMDb risolve un contenuto già presente su Plex
- **THEN** il bot mostra comunque la scheda di conferma con i pulsanti, senza verificare Plex, e la disponibilità viene comunicata solo dopo la conferma

### Requirement: Registrazione delle richieste già soddisfatte

Quando, alla conferma di una richiesta dell'intero contenuto (`season` vuota), il controllo Plex restituisce `present`, il bot SHALL, oltre a informare l'utente della disponibilità, registrare sul Google Sheet una nuova riga con `status = 'completata'` e SHALL pubblicare nel canale di log un messaggio SENZA tastiera inline che identifica il richiedente e il contenuto come già soddisfatto. Il bot SHALL registrare un tentativo per ogni conferma, senza aggregare conferme di utenti diversi. Le richieste di singola stagione SHALL NOT essere registrate da questo meccanismo. Un errore di scrittura sullo Sheet o di pubblicazione nel canale SHALL NOT impedire l'invio del messaggio di disponibilità all'utente.

#### Scenario: Contenuto presente registrato

- **WHEN** un utente conferma un film già presente su Plex
- **THEN** l'utente riceve un messaggio che indica che la richiesta non è stata inoltrata perché il contenuto è già disponibile su Plex, una nuova riga con `status = 'completata'` viene aggiunta sullo Sheet e il canale di log riceve un messaggio senza pulsanti che segnala la richiesta come già soddisfatta

#### Scenario: Due utenti sullo stesso titolo presente

- **WHEN** due utenti diversi confermano lo stesso film già presente su Plex
- **THEN** vengono registrate due righe `completata` distinte e pubblicati due messaggi nel canale di log, senza aggregazione

#### Scenario: Singola stagione esclusa

- **WHEN** un utente conferma la richiesta di una singola stagione già presente su Plex
- **THEN** il meccanismo di registrazione già-soddisfatta non scatta e non viene aggiunta alcuna riga `completata` né pubblicato un messaggio di richiesta soddisfatta

#### Scenario: Fallimento del logging non blocca l'utente

- **WHEN** la scrittura sullo Sheet o la pubblicazione nel canale di log fallisce durante la registrazione di una richiesta già soddisfatta
- **THEN** l'utente riceve comunque il messaggio di disponibilità
