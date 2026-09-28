## MODIFIED Requirements

### Requirement: Conferma mediante anteprima IMDb italiana

Dopo la risoluzione del singolo risultato, il bot SHALL mostrare la domanda di conferma e il solo link IMDb italiano assoluto, mantenendo abilitata l'anteprima Telegram del link. La scheda SHALL essere mostrata indipendentemente dalla disponibilità Plex, che in questa fase non viene verificata. Il testo SHALL NOT duplicare titolo, anno, genere o copertina già presentati dall'anteprima.

Per un film la domanda SHALL essere "Vuoi richiedere questo film?" con i pulsanti "✅ Richiedi" e "❌ Non cerco questo".

Per una serie la scheda SHALL servire soltanto a identificare il titolo: la domanda SHALL essere "È questa la serie?" con i pulsanti "👍 Sì, è questa" e "❌ No, cerca ancora". La scelta tra serie intera, stagione o episodi SHALL avvenire soltanto nella scheda Plex della serie definita dalla capability `season-requests`.

#### Scenario: Risultato confermabile

- **WHEN** la ricerca di un film risolve l'IMDb ID `tt33764258`
- **THEN** il bot mostra la domanda di conferma, `https://www.imdb.com/it/title/tt33764258/`, l'anteprima Telegram e i pulsanti per richiedere o cercare di nuovo, senza controllare Plex

#### Scenario: Scheda di una serie

- **WHEN** la ricerca di una serie risolve un IMDb ID
- **THEN** la scheda mostra "È questa la serie?", il link IMDb italiano, "👍 Sì, è questa" e "❌ No, cerca ancora", senza controllare Plex

#### Scenario: Serie non corretta

- **WHEN** l'utente preme "❌ No, cerca ancora" sulla scheda di una serie
- **THEN** il bot rimuove la tastiera e chiede di correggere il nome della serie, come per "❌ Non cerco questo"

#### Scenario: Scheda di un film

- **WHEN** la ricerca di un film risolve un IMDb ID
- **THEN** la scheda mostra "✅ Richiedi" e "❌ Non cerco questo"

#### Scenario: Anteprima non disponibile

- **WHEN** Telegram non riesce a generare l'anteprima del link
- **THEN** il link italiano resta visibile e utilizzabile senza richiedere al bot di duplicarne i metadati

### Requirement: Controllo Plex alla conferma

Il bot SHALL NOT controllare la disponibilità Plex alla ricerca. Per un film il controllo SHALL avvenire quando l'utente preme "✅ Richiedi". Per una serie il controllo SHALL avvenire quando l'utente preme "👍 Sì, è questa", per comporre la scheda Plex della serie, e di nuovo quando conferma una richiesta. Ogni controllo SHALL avvenire una sola volta per pressione, entro il budget complessivo.

Se alla conferma di una richiesta dell'intero contenuto (`season` vuota) il controllo restituisce `present`, il bot SHALL NOT creare né modificare una richiesta aperta sul Google Sheet:

- per un film SHALL mostrare i dettagli di disponibilità;
- per una serie SHALL inviare la scheda Plex della serie. Può succedere con un pulsante legacy o se la serie è stata aggiunta nel frattempo.

Se il controllo restituisce `unknown`, il bot SHALL informare l'utente e proseguire fail-open.

#### Scenario: Presente alla conferma

- **WHEN** l'utente preme "✅ Richiedi" per un film e il controllo Plex restituisce `present`
- **THEN** il bot mostra i dettagli di disponibilità e non crea né accoda una richiesta aperta

#### Scenario: Assente alla conferma

- **WHEN** l'utente preme "✅ Richiedi tutta la serie" e il controllo Plex restituisce `absent`
- **THEN** il bot procede con deduplicazione e creazione o accodamento della richiesta dell'intera serie

#### Scenario: Serie aggiunta nel frattempo

- **WHEN** l'utente preme "✅ Richiedi tutta la serie" o un pulsante legacy `series:tt1234567` e il controllo restituisce `present`
- **THEN** il bot non crea né accoda una richiesta, non scrive un log "già soddisfatta" e invia la scheda Plex della serie

#### Scenario: Nessun controllo alla ricerca

- **WHEN** la ricerca IMDb risolve un contenuto già presente su Plex
- **THEN** il bot mostra comunque la scheda di conferma con i pulsanti, senza verificare Plex

### Requirement: Registrazione delle richieste già soddisfatte

Alla conferma della richiesta di un film, se il controllo Plex restituisce `present`, il bot SHALL eseguire queste azioni:

- informare l'utente della disponibilità;
- pubblicare nel canale di log un messaggio SENZA tastiera inline, che identifica il richiedente e il contenuto come già soddisfatto;
- registrare sul Google Sheet una nuova riga con `status = 'completata'`. Se la pubblicazione nel canale è riuscita, la riga SHALL contenere `chat_id` e `msg_id` di quel messaggio.

Il bot SHALL registrare un tentativo per ogni conferma, senza aggregare conferme di utenti diversi. Le serie, sia intere sia stagionali, SHALL NOT essere registrate da questo meccanismo. Un errore di scrittura sullo Sheet o di pubblicazione nel canale SHALL NOT impedire l'invio del messaggio di disponibilità all'utente.

#### Scenario: Contenuto presente registrato

- **WHEN** un utente conferma un film già presente su Plex
- **THEN** l'utente riceve un messaggio che indica che la richiesta non è stata inoltrata perché il contenuto è già disponibile su Plex, il canale di log riceve un messaggio senza pulsanti che segnala la richiesta come già soddisfatta, e sullo Sheet viene aggiunta una nuova riga con `status = 'completata'` e il riferimento a quel messaggio

#### Scenario: Due utenti sullo stesso titolo presente

- **WHEN** due utenti diversi confermano lo stesso film già presente su Plex
- **THEN** vengono registrate due righe `completata` distinte e pubblicati due messaggi nel canale di log, senza aggregazione

#### Scenario: Singola stagione esclusa

- **WHEN** un utente conferma la richiesta di una singola stagione già presente su Plex
- **THEN** il meccanismo di registrazione già-soddisfatta non scatta: non viene aggiunta alcuna riga `completata` né pubblicato un messaggio di richiesta soddisfatta

#### Scenario: Serie presente esclusa

- **WHEN** un utente apre la scheda Plex di una serie presente
- **THEN** non viene aggiunta alcuna riga `completata` né pubblicato un messaggio di richiesta soddisfatta

#### Scenario: Fallimento del logging non blocca l'utente

- **WHEN** la scrittura sullo Sheet o la pubblicazione nel canale di log fallisce durante la registrazione di una richiesta già soddisfatta
- **THEN** l'utente riceve comunque il messaggio di disponibilità

### Requirement: Pulsante di nuova richiesta sugli esiti terminali

Ogni messaggio che rappresenta un esito terminale del flusso di conferma SHALL includere nella tastiera inline il pulsante "🔎 Fai una nuova richiesta", con `callback_data` `start:new`. Gli esiti terminali sono:

- film già disponibile su Plex (richiesta non inoltrata);
- richiesta dell'intero contenuto inoltrata;
- richiesta di stagione inoltrata;
- accodamento a una richiesta aperta come nuovo utente;
- utente già presente nella lista di attesa.

In tutti gli esiti terminali il pulsante SHALL essere l'unico della tastiera. La scheda Plex di una serie presente, che non è un esito terminale, SHALL includere il pulsante come ultima riga, dopo i pulsanti definiti dalla capability `season-requests`.

Quando l'utente preme il pulsante, il bot SHALL riprodurre il comportamento del comando `/start`, inviando il messaggio iniziale e il menù di scelta del tipo di contenuto. Il bot SHALL NOT introdurre alcun comando `/richiesta`. Il bot SHALL NOT rimuovere né disattivare il pulsante dopo la pressione, così che resti utilizzabile anche sui messaggi storici.

#### Scenario: Pulsante su richiesta inoltrata

- **WHEN** l'utente conferma una richiesta dell'intero contenuto assente su Plex e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

#### Scenario: Pulsante su richiesta di stagione inoltrata

- **WHEN** l'utente conferma una richiesta di stagione e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante su contenuto già disponibile

- **WHEN** l'utente conferma un film già presente su Plex e la richiesta non viene inoltrata
- **THEN** il messaggio che comunica la disponibilità include soltanto il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante sulla scheda di una serie presente

- **WHEN** il bot mostra la scheda Plex di una serie presente
- **THEN** l'ultima riga della tastiera è "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante su accodamento a richiesta esistente

- **WHEN** l'utente si accoda come nuovo utente a una richiesta aperta, oppure è già presente nella lista di attesa
- **THEN** il messaggio di esito include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pressione del pulsante

- **WHEN** l'utente preme "🔎 Fai una nuova richiesta"
- **THEN** il bot invia il messaggio iniziale con il menù di scelta del tipo di contenuto, identico all'esito del comando `/start`, senza introdurre alcun comando `/richiesta`

## REMOVED Requirements

### Requirement: Ritiro del log già soddisfatto

**Reason**: Per le serie il log "già soddisfatta" non viene più scritto, quindi non c'è nulla da ritirare quando l'utente conferma una stagione.

**Migration**: Le conferme stagionali da pulsanti legacy con riferimento al log vengono inoltrate normalmente, senza ritirare nulla. Eventuali righe e messaggi "già soddisfatta" delle serie scritti prima del rilascio restano come storico.
