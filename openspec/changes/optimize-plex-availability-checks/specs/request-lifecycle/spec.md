## ADDED Requirements

### Requirement: Feedback durante la verifica

Quando l'utente invia il titolo di un film o di una serie, il bot SHALL inviare immediatamente un messaggio che comunica la ricerca del titolo e il controllo Plex. Al termine SHALL sostituire quel messaggio con i dettagli di disponibilità, con la normale conferma oppure con la conferma accompagnata dall'avviso di verifica non riuscita. Un errore nella modifica del messaggio SHALL degradare all'invio di un nuovo messaggio finale e SHALL NOT interrompere il flusso.

#### Scenario: Contenuto presente dopo una verifica lenta

- **WHEN** la verifica richiede un tempo percepibile e restituisce `present`
- **THEN** l'utente vede prima il messaggio di avanzamento e poi, nello stesso messaggio quando Telegram lo consente, i dettagli Plex

#### Scenario: Modifica Telegram non riuscita

- **WHEN** Telegram rifiuta la modifica del messaggio di avanzamento
- **THEN** il bot invia il risultato come nuovo messaggio senza perdere l'esito del controllo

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

## MODIFIED Requirements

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
