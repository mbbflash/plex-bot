# request-lifecycle Specification

## Purpose

Definire il ciclo di vita delle richieste sul Google Sheet: gli esiti finali vengono registrati con soft-delete invece di cancellare le righe, preservando lo storico senza bloccare nuove richieste.

## Requirements

### Requirement: Soft-delete delle richieste chiuse

Quando l'admin chiude una richiesta dal canale di log, il bot SHALL aggiornare la riga sullo Sheet impostando `status: 'completata'` (esito "success") o `status: 'declinata'` (esito "deny") invece di cancellarla. Le notifiche agli utenti in attesa e l'aggiornamento del messaggio nel canale di log SHALL restare invariati.

#### Scenario: Richiesta completata

- **WHEN** l'admin preme "success" sul messaggio di log di una richiesta
- **THEN** la riga resta sullo Sheet con `status = 'completata'` e tutti gli utenti in `users` ricevono la notifica di completamento

#### Scenario: Richiesta declinata

- **WHEN** l'admin preme "deny" sul messaggio di log di una richiesta
- **THEN** la riga resta sullo Sheet con `status = 'declinata'` e tutti gli utenti in `users` ricevono la notifica di declino

### Requirement: Le richieste chiuse non bloccano nuove richieste

Una riga con `status` `completata` o `declinata` SHALL essere considerata chiusa: il lookup di richieste esistenti sul Google Sheet (`getRow`, `/resend`, chiusura dal log) SHALL considerare solo le righe aperte (`status` vuoto o `attesa`). Durante una nuova richiesta, il bot SHALL tuttavia controllare prima la disponibilità corrente su Plex: una riga storica chiusa non blocca una nuova richiesta soltanto quando il contenuto non risulta presente nelle librerie Plex autorizzate o quando il controllo Plex non è riuscito.

#### Scenario: Titolo storico completato ancora presente su Plex

- **WHEN** un utente richiede un titolo con una riga storica `completata` e il titolo risulta presente nelle librerie Plex autorizzate
- **THEN** il bot informa l'utente della disponibilità e non crea una nuova riga né lo accoda a una richiesta

#### Scenario: Titolo storico completato non più presente su Plex

- **WHEN** un utente richiede un titolo la cui unica riga sullo Sheet ha `status = 'completata'` ma il titolo non risulta presente nelle librerie Plex autorizzate
- **THEN** il bot crea una nuova riga con stato nuova invece di accodare l'utente alla riga chiusa

#### Scenario: Chiusura con riga storica presente

- **WHEN** esistono per lo stesso id una riga chiusa e una aperta e l'admin chiude la richiesta dal log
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
