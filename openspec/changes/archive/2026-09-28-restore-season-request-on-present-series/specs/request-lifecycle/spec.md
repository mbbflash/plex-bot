## MODIFIED Requirements

### Requirement: Registrazione delle richieste già soddisfatte

Alla conferma di una richiesta dell'intero contenuto (`season` vuota), se il controllo Plex restituisce `present`, il bot SHALL eseguire queste azioni:

- informare l'utente della disponibilità;
- pubblicare nel canale di log un messaggio SENZA tastiera inline, che identifica il richiedente e il contenuto come già soddisfatto;
- registrare sul Google Sheet una nuova riga con `status = 'completata'`. Se la pubblicazione nel canale è riuscita, la riga SHALL contenere `chat_id` e `msg_id` di quel messaggio.

Il bot SHALL registrare un tentativo per ogni conferma, senza aggregare conferme di utenti diversi. Le richieste di singola stagione SHALL NOT essere registrate da questo meccanismo. Un errore di scrittura sullo Sheet o di pubblicazione nel canale SHALL NOT impedire l'invio del messaggio di disponibilità all'utente.

#### Scenario: Contenuto presente registrato

- **WHEN** un utente conferma un film già presente su Plex
- **THEN** l'utente riceve un messaggio che indica che la richiesta non è stata inoltrata perché il contenuto è già disponibile su Plex, il canale di log riceve un messaggio senza pulsanti che segnala la richiesta come già soddisfatta, e sullo Sheet viene aggiunta una nuova riga con `status = 'completata'` e il riferimento a quel messaggio

#### Scenario: Due utenti sullo stesso titolo presente

- **WHEN** due utenti diversi confermano lo stesso film già presente su Plex
- **THEN** vengono registrate due righe `completata` distinte e pubblicati due messaggi nel canale di log, senza aggregazione

#### Scenario: Singola stagione esclusa

- **WHEN** un utente conferma la richiesta di una singola stagione già presente su Plex
- **THEN** il meccanismo di registrazione già-soddisfatta non scatta: non viene aggiunta alcuna riga `completata` né pubblicato un messaggio di richiesta soddisfatta

#### Scenario: Fallimento del logging non blocca l'utente

- **WHEN** la scrittura sullo Sheet o la pubblicazione nel canale di log fallisce durante la registrazione di una richiesta già soddisfatta
- **THEN** l'utente riceve comunque il messaggio di disponibilità

### Requirement: Pulsante di nuova richiesta sugli esiti terminali

Ogni messaggio che rappresenta un esito terminale del flusso di conferma SHALL includere nella tastiera inline il pulsante "🔎 Fai una nuova richiesta", con `callback_data` `start:new`. Gli esiti terminali sono:

- contenuto già disponibile su Plex (richiesta non inoltrata);
- richiesta dell'intero contenuto inoltrata;
- richiesta di stagione inoltrata;
- accodamento a una richiesta aperta come nuovo utente;
- utente già presente nella lista di attesa.

Il pulsante SHALL essere l'unico della tastiera in tutti gli esiti terminali tranne uno: l'esito "già disponibile" di una serie SHALL includere anche i pulsanti stagionali definiti dalla capability `season-requests`.

Quando l'utente preme il pulsante, il bot SHALL riprodurre il comportamento del comando `/start`, inviando il messaggio iniziale e il menù di scelta del tipo di contenuto. Il bot SHALL NOT introdurre alcun comando `/richiesta`. Il bot SHALL NOT rimuovere né disattivare il pulsante dopo la pressione, così che resti utilizzabile anche sui messaggi storici.

#### Scenario: Pulsante su richiesta inoltrata

- **WHEN** l'utente conferma una richiesta dell'intero contenuto assente su Plex e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

#### Scenario: Pulsante su richiesta di stagione inoltrata

- **WHEN** l'utente conferma una richiesta di stagione e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante su contenuto già disponibile

- **WHEN** l'utente conferma una richiesta dell'intero contenuto già presente su Plex e la richiesta non viene inoltrata
- **THEN** il messaggio che comunica la disponibilità include il pulsante "🔎 Fai una nuova richiesta"; i pulsanti stagionali compaiono accanto solo se il contenuto è una serie

#### Scenario: Pulsante su accodamento a richiesta esistente

- **WHEN** l'utente si accoda come nuovo utente a una richiesta aperta, oppure è già presente nella lista di attesa
- **THEN** il messaggio di esito include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pressione del pulsante

- **WHEN** l'utente preme "🔎 Fai una nuova richiesta"
- **THEN** il bot invia il messaggio iniziale con il menù di scelta del tipo di contenuto, identico all'esito del comando `/start`, senza introdurre alcun comando `/richiesta`

## ADDED Requirements

### Requirement: Ritiro del log già soddisfatto

Quando l'utente conferma una richiesta stagionale che porta il riferimento a un log "già soddisfatta", il bot SHALL ritirare quel log. Il ritiro avviene dopo aver comunicato l'esito stagionale, qualunque esso sia: creazione, accodamento come nuovo utente o utente già in lista. Ritirare il log significa cancellare la riga corrispondente dal Google Sheet e il relativo messaggio dal canale di log.

Il bot SHALL cancellare la riga soltanto se soddisfa tutte queste condizioni:

- `status = 'completata'` e `season` vuota;
- `chat_id` uguale al canale di log e `msg_id` uguale al riferimento;
- stesso IMDb ID della richiesta stagionale;
- l'utente che conferma è tra i richiedenti.

Il bot SHALL agire sul messaggio del canale soltanto dopo aver cancellato una riga valida. Se Telegram non consente di cancellare il messaggio, il bot SHALL modificarlo per indicare che la richiesta è stata ritirata e convertita nella richiesta stagionale.

Il ritiro SHALL essere best-effort e SHALL NOT modificare l'esito già comunicato all'utente. La sola pressione di un pulsante stagionale, senza conferma, SHALL NOT ritirare il log.

#### Scenario: Episodio mancante segnalato

- **WHEN** l'utente riceve "già disponibile" per una serie fino a `S01E05`, preme "🔄 Nuovi episodi S01" e poi "✅ Richiedi/aggiorna S01"
- **THEN** il bot crea o accoda la richiesta per `S01`, cancella la riga `completata` dallo Sheet e cancella il messaggio "già soddisfatta" dal canale di log

#### Scenario: Altra stagione confermata

- **WHEN** l'utente preme "📺 Altra stagione", risponde `2` e conferma `S02`
- **THEN** il log "già soddisfatta" viene ritirato come per la scorciatoia

#### Scenario: Flusso abbandonato

- **WHEN** l'utente preme "🔄 Nuovi episodi S01" ma non conferma la richiesta stagionale
- **THEN** la riga `completata` e il messaggio "già soddisfatta" restano invariati

#### Scenario: Riferimento non corrispondente

- **WHEN** una conferma stagionale porta un riferimento che non identifica una riga `completata` dello stesso utente e dello stesso IMDb ID
- **THEN** il bot non cancella alcuna riga e non modifica alcun messaggio del canale di log

#### Scenario: Seconda conferma dallo stesso esito

- **WHEN** l'utente conferma `S01` e poi `S02` partendo dallo stesso esito "già disponibile"
- **THEN** il primo ritiro cancella riga e messaggio; il secondo non trova corrispondenze e non produce effetti

#### Scenario: Messaggio non più cancellabile

- **WHEN** Telegram rifiuta la cancellazione del messaggio di log
- **THEN** il bot modifica il messaggio per indicare che è stato ritirato e convertito nella richiesta stagionale, e la riga resta cancellata dallo Sheet

#### Scenario: Errore durante il ritiro

- **WHEN** la cancellazione della riga sullo Sheet fallisce
- **THEN** l'utente ha già ricevuto l'esito della richiesta stagionale e il messaggio del canale resta invariato
