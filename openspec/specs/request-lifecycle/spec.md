# request-lifecycle Specification

## Purpose

Definire il ciclo di vita delle richieste sul Google Sheet: gli esiti finali vengono registrati con soft-delete invece di cancellare le righe, preservando lo storico senza bloccare nuove richieste.

## Requirements

### Requirement: Soft-delete delle richieste chiuse

Quando l'admin chiude una richiesta dal canale di log, il bot SHALL ricostruire dal messaggio la chiave composta `(id, season)` e SHALL aggiornare esclusivamente la riga aperta corrispondente sullo Sheet, impostando `status: 'completata'` (esito "success") o `status: 'declinata'` (esito "deny") invece di cancellarla. Per una richiesta dell'intero contenuto `season` SHALL essere vuota. Le notifiche agli utenti in attesa e l'aggiornamento del messaggio nel canale di log SHALL includere `Sxx` per una richiesta stagionale.

#### Scenario: Richiesta stagionale completata

- **WHEN** l'admin preme "success" sul messaggio di log della richiesta `(id, season = 3)`
- **THEN** soltanto quella riga resta sullo Sheet con `status = 'completata'` e tutti i relativi utenti ricevono una notifica che identifica `S03`

#### Scenario: Richiesta dell'intero contenuto declinata

- **WHEN** l'admin preme "deny" su un messaggio di log senza stagione
- **THEN** la riga aperta con lo stesso `id` e `season` vuota resta sullo Sheet con `status = 'declinata'` e tutti i relativi utenti ricevono la notifica di declino

#### Scenario: Due stagioni aperte dello stesso titolo

- **WHEN** esistono richieste aperte per `S03` e `S04` dello stesso `id` e l'admin completa `S04`
- **THEN** lo stato e il messaggio di `S03` restano invariati

### Requirement: Le richieste chiuse non bloccano nuove richieste

Una riga con `status` `completata` o `declinata` SHALL essere considerata chiusa. La deduplicazione, `getRow`, `/resend`, gli aggiornamenti, l'accodamento e la chiusura dal log SHALL confrontare la coppia `(id, season)`, normalizzando una stagione assente o vuota come richiesta dell'intero contenuto, e SHALL considerare soltanto la riga aperta con la stessa coppia. Durante una richiesta dell'intero contenuto, il bot SHALL controllare prima la disponibilità Plex e SHALL bloccare la creazione quando il contenuto è presente. Durante una richiesta stagionale, la presenza della serie o della stagione su Plex SHALL NOT bloccare la creazione di una nuova riga quando l'unica riga con la stessa coppia è chiusa.

#### Scenario: Accodamento alla stessa stagione

- **WHEN** esiste una richiesta aperta `(id, season = 3)` e un altro utente conferma lo stesso `id` e `S03`
- **THEN** il bot aggiunge l'utente a quella riga invece di crearne una nuova

#### Scenario: Stagioni diverse dello stesso titolo

- **WHEN** esiste una richiesta aperta `(id, season = 3)` e un utente conferma lo stesso `id` con `S04`
- **THEN** il bot crea o accoda esclusivamente la richiesta `(id, season = 4)` senza modificare `S03`

#### Scenario: Richiesta intera e richiesta stagionale

- **WHEN** esiste una richiesta aperta con `season` vuota e un utente conferma una stagione dello stesso `id`
- **THEN** la richiesta dell'intero contenuto non deduplica né assorbe automaticamente la richiesta stagionale

#### Scenario: Nuova richiesta per una stagione già completata

- **WHEN** l'unica riga `(id, season = 3)` ha `status = 'completata'` e l'utente conferma nuovamente `S03`
- **THEN** il bot crea una nuova riga aperta per `S03`, anche se Plex contiene già episodi di quella stagione

#### Scenario: Titolo storico completato ancora presente su Plex

- **WHEN** un utente richiede un titolo con una riga storica `completata` e il titolo risulta presente nelle librerie Plex autorizzate
- **THEN** il bot informa l'utente della disponibilità e non crea una nuova riga né lo accoda a una richiesta

#### Scenario: Titolo storico completato non più presente su Plex

- **WHEN** un utente richiede un titolo la cui unica riga sullo Sheet ha `status = 'completata'` ma il titolo non risulta presente nelle librerie Plex autorizzate
- **THEN** il bot crea una nuova riga con stato nuova invece di accodare l'utente alla riga chiusa

#### Scenario: Chiusura con riga storica presente

- **WHEN** esistono per la stessa coppia `(id, season)` una riga chiusa e una aperta e l'admin chiude la richiesta dal log
- **THEN** viene aggiornata solo la riga aperta; la riga storica resta invariata

### Requirement: Feedback durante la verifica

Quando l'utente invia il titolo di un film o di una serie, il bot SHALL inviare immediatamente un messaggio che comunica la ricerca del titolo. Quel messaggio SHALL restare visibile nello storico. Al termine della sola risoluzione IMDb il bot SHALL inviare un nuovo messaggio di conferma. In questa fase il bot SHALL NOT verificare la disponibilità su Plex e SHALL NOT mostrare dettagli di disponibilità né avvisi di verifica non riuscita.

#### Scenario: Ricerca senza verifica Plex

- **WHEN** la ricerca IMDb risolve un risultato
- **THEN** l'utente vede prima il messaggio di avanzamento e poi la scheda di conferma come nuovo messaggio, senza alcun controllo Plex in questa fase, conservando entrambi nello storico

#### Scenario: Conferma della richiesta

- **WHEN** l'utente preme il pulsante “Richiedi” sul messaggio di conferma
- **THEN** il bot conserva il testo della conferma, ne disattiva la tastiera inline e invia come nuovi messaggi lo stato di inoltro e il risultato finale

### Requirement: Comunicazione esplicita dell'esito sconosciuto

Quando Plex restituisce `unknown`, il bot SHALL informare l'utente in linguaggio non tecnico che la disponibilità non è stata verificata e che la richiesta può comunque proseguire. Poiché il controllo avviene soltanto alla conferma, l'avviso SHALL comparire insieme al risultato dell'inoltro e SHALL NOT essere anticipato alla ricerca. Il messaggio SHALL NOT esporre la ragione tecnica, credenziali, URL o configurazione; la creazione e la deduplicazione sullo Sheet SHALL restare fail-open.

#### Scenario: Richiesta creata senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e non esiste una richiesta aperta
- **THEN** il bot crea la richiesta e conferma sia l'inoltro sia il fatto che la disponibilità Plex non è stata verificata

#### Scenario: Accodamento senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e viene aggiunto a una richiesta aperta
- **THEN** il bot conferma l'accodamento e ricorda che la disponibilità Plex non è stata verificata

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

### Requirement: Stati canonici delle richieste

Il sistema SHALL riconoscere quattro stati: vuoto (nuova), `attesa`, `completata`, `declinata`, con mappatura unica stato → etichetta (📨 nuova, ⏸ in attesa, ✅ completata, ❌ declinata) usata in tutti i messaggi.

#### Scenario: Etichetta coerente tra log e /richieste

- **WHEN** una richiesta è in stato `attesa`
- **THEN** sia il messaggio nel canale di log sia la riga in `/richieste` la mostrano come "⏸ In attesa"

### Requirement: Username obbligatorio per i richiedenti

Il sistema SHALL richiedere uno username Telegram soltanto quando un utente conferma la creazione di una richiesta o l'accodamento a una richiesta aperta. Ricerca, annullamento, nuova ricerca, consultazione di `/richieste` e azioni amministrative nel canale di log SHALL NOT essere bloccate dall'assenza dello username.

#### Scenario: Creazione senza username

- **WHEN** un utente senza username preme `Richiedi` per un contenuto senza richiesta aperta
- **THEN** il bot non crea la richiesta e spiega come configurare lo username

#### Scenario: Accodamento senza username

- **WHEN** un utente senza username preme `Richiedi` per un contenuto con una richiesta aperta
- **THEN** il bot non aggiunge l'utente e spiega come configurare lo username

#### Scenario: Nuova ricerca senza username

- **WHEN** un utente senza username rifiuta il risultato e sceglie di cercare nuovamente
- **THEN** il bot permette la nuova ricerca senza mostrare l'avviso sullo username

#### Scenario: Azione amministrativa senza username

- **WHEN** un amministratore autorizzato senza username cambia lo stato di una richiesta nel canale di log
- **THEN** il bot elabora l'azione senza applicare il requisito destinato ai richiedenti

### Requirement: Conferma mediante anteprima IMDb italiana

Dopo la risoluzione del singolo risultato, il bot SHALL mostrare la domanda di conferma e il solo link IMDb italiano assoluto, mantenendo abilitata l'anteprima Telegram del link. La scheda SHALL essere mostrata indipendentemente dalla disponibilità Plex, che in questa fase non viene verificata. Il testo SHALL NOT duplicare titolo, anno, genere o copertina già presentati dall'anteprima.

Il pulsante di richiesta SHALL essere "✅ Richiedi" per un film e "✅ Richiedi la serie" per una serie, così da distinguere la richiesta dell'intera serie da "📺 Stagione o episodi mancanti".

#### Scenario: Risultato confermabile

- **WHEN** la ricerca risolve l'IMDb ID `tt33764258`
- **THEN** il bot mostra la domanda di conferma, `https://www.imdb.com/it/title/tt33764258/`, l'anteprima Telegram e i pulsanti per richiedere o cercare di nuovo, senza controllare Plex

#### Scenario: Scheda di una serie

- **WHEN** la ricerca di una serie risolve un IMDb ID
- **THEN** la scheda mostra "✅ Richiedi la serie", "📺 Stagione o episodi mancanti" e "❌ Non cerco questo"

#### Scenario: Scheda di un film

- **WHEN** la ricerca di un film risolve un IMDb ID
- **THEN** la scheda mostra "✅ Richiedi" e "❌ Non cerco questo"

#### Scenario: Anteprima non disponibile

- **WHEN** Telegram non riesce a generare l'anteprima del link
- **THEN** il link italiano resta visibile e utilizzabile senza richiedere al bot di duplicarne i metadati

### Requirement: Persistenza retrocompatibile dei metadati

Quando crea una nuova richiesta, il sistema SHALL salvare titolo, anno e tipo se l'arricchimento TMDB è disponibile. Quando un utente si accoda a una richiesta aperta priva di tali campi, il sistema SHALL aggiornarla con i metadati disponibili senza cambiare identità, creatore, timestamp o stato. I campi SHALL restare opzionali per consentire la lettura delle righe storiche.

#### Scenario: Nuova richiesta arricchita

- **WHEN** l'utente conferma una richiesta e TMDB restituisce metadati validi
- **THEN** la nuova riga conserva titolo, anno e tipo insieme ai dati esistenti

#### Scenario: Nuova richiesta senza metadati

- **WHEN** l'utente conferma una richiesta e TMDB non è disponibile
- **THEN** la nuova riga viene comunque creata con i dati esistenti e senza valori inventati nei campi opzionali

#### Scenario: Accodamento a richiesta storica

- **WHEN** l'utente si accoda a una richiesta aperta priva di metadati e l'arricchimento ha successo
- **THEN** il sistema aggiunge l'utente e completa i campi mancanti sulla stessa riga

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

### Requirement: Comunicazione dell'esito completato

Quando l'admin completa una richiesta dal canale di log, la notifica inviata agli utenti in attesa SHALL confermare il completamento e invitare a sostenere il servizio con `/dona`. La notifica SHALL NOT includere l'invito testuale a usare `/start` per una nuova richiesta e SHALL includere al suo posto la tastiera inline con il pulsante "🔎 Fai una nuova richiesta" (`callback_data` `start:new`). Le notifiche degli altri esiti amministrativi (richiesta in pausa, richiesta rifiutata) SHALL NOT includere tale pulsante.

#### Scenario: Notifica di completamento con pulsante di nuova richiesta

- **WHEN** l'admin completa una richiesta e gli utenti in attesa ricevono la notifica di completamento
- **THEN** il messaggio conferma il completamento, cita `/dona`, non contiene la riga "Usa il comando /start" e include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

#### Scenario: Notifica di esito negativo senza pulsante

- **WHEN** l'admin mette in pausa o rifiuta una richiesta e gli utenti in attesa ricevono la relativa notifica
- **THEN** il messaggio non include il pulsante "🔎 Fai una nuova richiesta"

### Requirement: Ritiro del log già soddisfatto

Quando l'utente conferma una richiesta stagionale che porta il riferimento a un log "già soddisfatta", il bot SHALL ritirare quel log. Il ritiro avviene dopo aver comunicato l'esito stagionale, qualunque esso sia: creazione, accodamento come nuovo utente o utente già in lista. Ritirare il log significa cancellare la riga corrispondente dal Google Sheet e il relativo messaggio dal canale di log.

Il bot SHALL cancellare la riga soltanto se soddisfa tutte queste condizioni:

- `status = 'completata'` e `season` vuota;
- `chat_id` uguale al canale di log e `msg_id` uguale al riferimento;
- stesso IMDb ID della richiesta stagionale;
- l'utente che conferma è tra i richiedenti.

Il bot SHALL agire sul messaggio del canale soltanto dopo aver cancellato una riga valida. Se Telegram non consente di cancellare il messaggio, il bot SHALL modificarlo mantenendo il creatore e il link IMDb e indicando che la richiesta è stata ritirata e convertita nella richiesta stagionale.

Il ritiro SHALL essere best-effort e SHALL NOT modificare l'esito già comunicato all'utente. La sola pressione di un pulsante stagionale, senza conferma, SHALL NOT ritirare il log.

#### Scenario: Episodio mancante segnalato

- **WHEN** l'utente riceve "già disponibile" per una serie fino a `S01E05`, preme "🔄 Nuovi episodi S01" e poi "✅ Richiedi S01 / episodi mancanti"
- **THEN** il bot crea o accoda la richiesta per `S01`, cancella la riga `completata` dallo Sheet e cancella il messaggio "già soddisfatta" dal canale di log

#### Scenario: Altra stagione confermata

- **WHEN** l'utente preme "📺 Altra stagione o episodi" o "🆕 Nuova stagione S02" e conferma `S02`
- **THEN** il log "già soddisfatta" viene ritirato come per "🔄 Nuovi episodi"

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

- **WHEN** Telegram rifiuta la cancellazione del messaggio di log confermato da `@alice` per `S01`
- **THEN** il bot modifica il messaggio in `Creatore: @alice`, il link IMDb italiano e `Stato: ↪️ Ritirata (convertita in richiesta S01)`, e la riga resta cancellata dallo Sheet

#### Scenario: Errore durante il ritiro

- **WHEN** la cancellazione della riga sullo Sheet fallisce
- **THEN** l'utente ha già ricevuto l'esito della richiesta stagionale e il messaggio del canale resta invariato
