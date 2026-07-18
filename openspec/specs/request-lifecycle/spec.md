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

Quando l'utente invia il titolo di un film o di una serie, il bot SHALL inviare immediatamente un messaggio che comunica la ricerca del titolo e il controllo Plex. Quel messaggio SHALL restare visibile nello storico. Al termine il bot SHALL inviare un nuovo messaggio con i dettagli di disponibilità, con la normale conferma oppure con la conferma accompagnata dall'avviso di verifica non riuscita.

#### Scenario: Contenuto presente dopo una verifica lenta

- **WHEN** la verifica richiede un tempo percepibile e restituisce `present`
- **THEN** l'utente vede prima il messaggio di avanzamento e poi i dettagli Plex come nuovo messaggio, conservando entrambi nello storico

#### Scenario: Conferma della richiesta

- **WHEN** l'utente preme il pulsante “Richiedi” sul messaggio di conferma
- **THEN** il bot conserva il testo della conferma, ne disattiva la tastiera inline e invia come nuovi messaggi lo stato di inoltro e il risultato finale

### Requirement: Comunicazione esplicita dell'esito sconosciuto

Quando Plex restituisce `unknown`, il bot SHALL informare l'utente in linguaggio non tecnico che la disponibilità non è stata verificata e che la richiesta può comunque proseguire. Il messaggio SHALL NOT esporre la ragione tecnica, credenziali, URL o configurazione; la creazione e la deduplicazione sullo Sheet SHALL restare fail-open.

#### Scenario: Verifica iniziale non riuscita

- **WHEN** il primo controllo Plex restituisce `unknown`
- **THEN** il bot mostra l'avviso e il pulsante per inoltrare comunque la richiesta

#### Scenario: Richiesta creata senza verifica Plex

- **WHEN** l'utente conferma dopo un esito `unknown` e non esiste una richiesta aperta
- **THEN** il bot crea la richiesta e conferma sia l'inoltro sia il fatto che la disponibilità Plex non è stata verificata

#### Scenario: Accodamento senza verifica Plex

- **WHEN** l'utente conferma dopo un esito `unknown` e viene aggiunto a una richiesta aperta
- **THEN** il bot conferma l'accodamento e ricorda che la disponibilità Plex non è stata verificata

### Requirement: Doppio controllo prima della creazione

Il bot SHALL controllare la disponibilità Plex dopo la risoluzione IMDb. Quando l'utente conferma, il bot SHALL riutilizzare un esito recente disponibile nello stesso processo; se l'esito non è più recente o non è disponibile, SHALL ripetere il controllo entro il budget complessivo. Il bot SHALL NOT forzare una scansione completa quando possiede già un esito recente. Se un controllo restituisce `present`, il bot SHALL mostrare i dettagli Plex e SHALL NOT creare né modificare righe sul Google Sheet. Se restituisce `unknown`, SHALL informare l'utente e proseguire fail-open.

#### Scenario: Contenuto già presente alla ricerca

- **WHEN** la ricerca IMDb risolve un contenuto già presente su Plex
- **THEN** il bot mostra i dettagli di disponibilità senza presentare il pulsante “Richiedi”

#### Scenario: Conferma con esito assente recente

- **WHEN** l'utente conferma poco dopo un controllo `absent` ancora considerato recente nello stesso processo
- **THEN** il bot riutilizza quell'esito senza forzare una nuova scansione completa e procede con deduplicazione e creazione o accodamento

#### Scenario: Conferma gestita da un nuovo container

- **WHEN** la conferma viene gestita da un processo che non possiede l'esito precedente
- **THEN** il bot esegue un nuovo controllo entro il budget complessivo prima di consultare o modificare lo Sheet

#### Scenario: Conferma dopo un fallimento recente

- **WHEN** il primo controllo ha restituito `unknown` e il cooldown è ancora attivo nello stesso processo
- **THEN** il bot non attende un secondo tentativo Plex, informa l'utente e prosegue con deduplicazione e creazione o accodamento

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

Dopo la risoluzione del singolo risultato, il bot SHALL mostrare la domanda di conferma e il solo link IMDb italiano assoluto, mantenendo abilitata l'anteprima Telegram del link. Il testo SHALL NOT duplicare titolo, anno, genere o copertina già presentati dall'anteprima.

#### Scenario: Risultato confermabile

- **WHEN** la ricerca risolve l'IMDb ID `tt33764258` e Plex non segnala il contenuto come presente
- **THEN** il bot mostra la domanda di conferma, `https://www.imdb.com/it/title/tt33764258/`, l'anteprima Telegram e i pulsanti per richiedere o cercare di nuovo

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
