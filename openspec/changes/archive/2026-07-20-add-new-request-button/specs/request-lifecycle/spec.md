## ADDED Requirements

### Requirement: Pulsante di nuova richiesta sugli esiti terminali

Ogni messaggio che rappresenta un esito terminale del flusso di conferma SHALL includere una tastiera inline con un unico pulsante "🔎 Fai una nuova richiesta" avente `callback_data` `start:new`. Gli esiti terminali sono: contenuto già disponibile su Plex (richiesta non inoltrata), richiesta dell'intero contenuto inoltrata, richiesta di stagione inoltrata, accodamento a una richiesta aperta come nuovo utente, e utente già presente nella lista di attesa. Quando l'utente preme il pulsante, il bot SHALL riprodurre il comportamento del comando `/start`, inviando il messaggio iniziale e il menù di scelta del tipo di contenuto. Il bot SHALL NOT introdurre alcun comando `/richiesta` e SHALL NOT rimuovere né disattivare il pulsante dopo la pressione, così che resti utilizzabile anche sui messaggi storici.

#### Scenario: Pulsante su richiesta inoltrata

- **WHEN** l'utente conferma una richiesta dell'intero contenuto assente su Plex e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

#### Scenario: Pulsante su richiesta di stagione inoltrata

- **WHEN** l'utente conferma una richiesta di stagione e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante su contenuto già disponibile

- **WHEN** l'utente conferma una richiesta dell'intero contenuto già presente su Plex e la richiesta non viene inoltrata
- **THEN** il messaggio che comunica la disponibilità include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante su accodamento a richiesta esistente

- **WHEN** l'utente si accoda come nuovo utente a una richiesta aperta, oppure è già presente nella lista di attesa
- **THEN** il messaggio di esito include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pressione del pulsante

- **WHEN** l'utente preme "🔎 Fai una nuova richiesta"
- **THEN** il bot invia il messaggio iniziale con il menù di scelta del tipo di contenuto, identico all'esito del comando `/start`, senza introdurre alcun comando `/richiesta`

### Requirement: Comunicazione dell'esito completato

Quando l'admin completa una richiesta dal canale di log, la notifica inviata agli utenti in attesa SHALL confermare il completamento e invitare a sostenere il servizio con `/dona`. La notifica SHALL NOT includere l'invito testuale a usare `/start` per una nuova richiesta e SHALL includere al suo posto la tastiera inline con il pulsante "🔎 Fai una nuova richiesta" (`callback_data` `start:new`). Le notifiche degli altri esiti amministrativi (richiesta in pausa, richiesta rifiutata) SHALL NOT includere tale pulsante.

#### Scenario: Notifica di completamento con pulsante di nuova richiesta

- **WHEN** l'admin completa una richiesta e gli utenti in attesa ricevono la notifica di completamento
- **THEN** il messaggio conferma il completamento, cita `/dona`, non contiene la riga "Usa il comando /start" e include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

#### Scenario: Notifica di esito negativo senza pulsante

- **WHEN** l'admin mette in pausa o rifiuta una richiesta e gli utenti in attesa ricevono la relativa notifica
- **THEN** il messaggio non include il pulsante "🔎 Fai una nuova richiesta"
