# season-requests Specification

## Purpose

Consentire agli utenti di richiedere una stagione specifica di una serie mantenendo distinta l'identità IMDb dalla stagione e mostrando la copertura Plex disponibile.

## Requirements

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

### Requirement: Copertura Plex della stagione selezionata

Prima della conferma il bot SHALL mostrare la copertura corrente della stagione selezionata quando può determinarla da Plex. Se esistono episodi numerati per quella stagione, il sistema SHALL indicare l'episodio con `index` numericamente più alto; la presenza di episodi SHALL NOT essere interpretata come prova che la stagione sia completa.

#### Scenario: Stagione presente con episodi

- **WHEN** Plex contiene episodi della stagione 3 fino all'indice 8
- **THEN** il bot informa l'utente che Plex arriva attualmente fino a `S03E08` e continua a mostrare il pulsante di conferma

#### Scenario: Serie presente ma stagione assente

- **WHEN** Plex contiene la serie ma nessun episodio con `parentIndex = 3`
- **THEN** il bot indica che `S03` non è attualmente presente e consente di confermare la richiesta

#### Scenario: Copertura non verificabile

- **WHEN** Plex restituisce disponibilità sconosciuta per timeout o errore
- **THEN** il bot non dichiara la stagione assente, informa in modo neutro che la copertura non è verificabile e consente di confermare

### Requirement: Conferma non bloccante di una richiesta stagionale

Quando l'utente conferma una richiesta stagionale, il bot SHALL ripetere il controllo Plex con refresh forzato e SHALL consentire la creazione o l'accodamento indipendentemente dal fatto che la stagione sia assente o già presente. Il riepilogo amministrativo SHALL riportare la copertura rilevata dal controllo finale quando disponibile.

#### Scenario: Stagione ancora assente alla conferma

- **WHEN** il controllo finale non trova episodi della stagione selezionata
- **THEN** il bot crea o accoda la richiesta stagionale e il log indica che la stagione non risulta presente

#### Scenario: Stagione già presente alla conferma

- **WHEN** il controllo finale trova la stagione selezionata fino a `S03E08`
- **THEN** il bot crea o accoda comunque la richiesta e il log indica la copertura corrente `S03E08`

#### Scenario: Nuovo episodio aggiunto tra selezione e conferma

- **WHEN** il primo controllo mostrava `S03E08` e il refresh finale trova `S03E09`
- **THEN** la richiesta non viene bloccata e il messaggio amministrativo usa la copertura aggiornata `S03E09`

### Requirement: Persistenza separata della stagione

Il sistema SHALL salvare la stagione normalizzata nella colonna nullable `season` del Google Sheet e SHALL lasciare invariato il link IMDb nella colonna `id`. Una cella `season` vuota SHALL continuare a rappresentare una richiesta dell'intero contenuto.

#### Scenario: Nuova richiesta per una stagione

- **WHEN** un utente conferma `S03` per `imdb.com/title/tt1234567`
- **THEN** la nuova riga contiene `id = 'imdb.com/title/tt1234567'` e `season = 3`

#### Scenario: Compatibilità di una riga storica

- **WHEN** il bot legge una riga esistente con la cella `season` vuota
- **THEN** la tratta come richiesta dell'intero contenuto e mantiene il comportamento precedente

### Requirement: Presentazione coerente della stagione

Il sistema SHALL formattare una stagione salvata come numero usando il codice `Sxx` nei messaggi utente e amministrativi. Il messaggio del canale di log SHALL contenere il link IMDb italiano assoluto e una riga separata con la stagione, affinché la chiusura amministrativa possa ricostruire la chiave completa.

#### Scenario: Log di una richiesta stagionale

- **WHEN** viene creata una richiesta con IMDb ID `tt1234567` e `season = 3`
- **THEN** il log contiene `Richiede: https://www.imdb.com/it/title/tt1234567/` e `Stagione: S03` su righe distinte

#### Scenario: Notifica di completamento

- **WHEN** l'admin completa una richiesta per `season = 3`
- **THEN** ogni utente in attesa riceve una notifica che identifica `S03` e collega la richiesta all'URL IMDb italiano

### Requirement: Ripristino di un messaggio stagionale

Il comando amministrativo `/resend` SHALL accettare una stagione insieme all'IMDb ID per selezionare una richiesta stagionale. Un comando privo di stagione SHALL selezionare esclusivamente una richiesta dell'intero contenuto e SHALL NOT scegliere arbitrariamente una riga stagionale.

#### Scenario: Resend di una stagione specifica

- **WHEN** l'admin invia `/resend tt1234567 S03` e la richiesta `(id, season = 3)` è aperta
- **THEN** il bot rigenera e collega il messaggio amministrativo per quella richiesta

#### Scenario: Resend legacy con sole richieste stagionali

- **WHEN** l'admin invia `/resend tt1234567` ma per quell'ID esistono soltanto richieste stagionali
- **THEN** il bot non seleziona né modifica alcuna richiesta
