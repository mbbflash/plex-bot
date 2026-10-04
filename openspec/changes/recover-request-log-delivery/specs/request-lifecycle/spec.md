> **Vincolo attuale del progetto — 4 ottobre 2026:** Google Sheets resta l’archivio operativo; DynamoDB non è previsto per ora per scelta intenzionale. L’obiettivo di questa correzione resta valido, ma la variante descritta qui dipende da `serialize-request-mutations` e dalla sua ipotesi futura di DynamoDB. Prima di applicare le attività o sincronizzare i delta, rivedere persistenza e dipendenze per renderle compatibili con Sheets oppure rivalutare esplicitamente la scelta architetturale. La richiesta originaria di creare proposte non autorizza una migrazione.

## ADDED Requirements

### Requirement: Conferma subordinata alla consegna amministrativa

Per film assenti, serie intere e stagioni il sistema SHALL distinguere salvataggio e consegna del log. La creazione SHALL registrare atomicamente un lavoro di inoltro. Il bot SHALL comunicare "inoltrata" soltanto quando il messaggio admin è associato all'istanza e la tastiera amministrativa è stata attivata. Altrimenti SHALL comunicare che la richiesta è registrata ma l'inoltro non è completato, mantenendo l'eventuale avviso Plex unknown e il pulsante nuova richiesta.

#### Scenario: Canale non raggiungibile

- **WHEN** il salvataggio riesce e l'invio al canale fallisce
- **THEN** l'istanza e il lavoro pendente rimangono persistiti e l'utente non riceve una falsa conferma di inoltro

#### Scenario: Salvataggio della richiesta fallito

- **WHEN** la transazione iniziale non viene committata
- **THEN** il bot non pubblica un log e non comunica che la richiesta è registrata

#### Scenario: Invio e associazione riusciti

- **WHEN** richiesta, riferimento e tastiera sono persistiti o attivati correttamente
- **THEN** il bot conferma l'inoltro della stessa istanza

### Requirement: Recupero durevole degli inoltri

I lavori SHALL avere stati pending, sending, delivered o failed separati dallo stato funzionale. Un worker SHALL tentare automaticamente il recupero con backoff e un massimo di cinque tentativi, conservando i fallimenti esauriti e producendo un segnale operativo. Nuova conferma, join, already-joined e `/resend` SHALL poter riattivare il recupero senza creare una nuova istanza. Un lavoro riferito a una richiesta chiusa SHALL NOT pubblicare un log con azioni aperte.

#### Scenario: Utente già iscritto a richiesta orfana

- **WHEN** un utente già nella lista riprova una richiesta il cui log non è consegnato
- **THEN** il bot prova il recupero della stessa istanza prima di restituire l'esito, senza limitarsi al messaggio already-joined

#### Scenario: Recupero dopo cold start

- **WHEN** il processo iniziale termina dopo il commit e prima dell'invio
- **THEN** il worker successivo trova il lavoro persistito e riprende la consegna

#### Scenario: Tentativi automatici esauriti

- **WHEN** tutti i tentativi automatici falliscono
- **THEN** il lavoro resta failed, viene segnalato operativamente e un recupero esplicito rimane possibile

#### Scenario: Chiusura prima del recupero

- **WHEN** l'istanza è stata chiusa prima che il worker consegni un log pendente
- **THEN** non viene creato un messaggio con pulsanti che presentano la richiesta come aperta

### Requirement: Un solo messaggio amministrativo valido

Il servizio di consegna SHALL pubblicare nuovi messaggi senza tastiera e SHALL attivarli soltanto dopo averli associati condizionalmente all'istanza. Un tentativo scaduto SHALL NOT sovrascrivere il riferimento corrente. Il sistema SHALL riusare un riferimento noto durante i retry. Una risposta Telegram persa può produrre copie fisiche, ma SHALL NOT rendere valide più copie per la stessa istanza.

#### Scenario: Risposta Telegram persa

- **WHEN** Telegram pubblica un messaggio ma il bot non riceve il suo ID
- **THEN** il recupero può inviare una copia e il messaggio sconosciuto rimane privo di azioni valide

#### Scenario: Attivazione della tastiera fallita

- **WHEN** il riferimento è persistito ma l'attivazione dei pulsanti fallisce
- **THEN** il retry ripara il messaggio noto senza pubblicare una nuova copia

#### Scenario: Due worker competono

- **WHEN** due tentativi elaborano lo stesso lavoro o un vecchio claim termina in ritardo
- **THEN** soltanto il tentativo corrente può associare un nuovo riferimento e ogni callback su copie obsolete viene ignorata

### Requirement: Contesto riproducibile del log

La richiesta SHALL conservare i dati necessari a rigenerare il proprio log, incluse intenzioni stagionali disponibili e copertura etichettata con il momento dell'osservazione. Creazione, join, recupero e `/resend` SHALL utilizzare il medesimo renderer. Dati legacy mancanti SHALL essere indicati come non disponibili senza inventare l'intenzione dalla copertura attuale. I tentativi di film già presenti SHALL mantenere il logging best-effort separato da questa outbox.

#### Scenario: Recupero di una stagione

- **WHEN** una richiesta di episodi mancanti viene consegnata dopo un riavvio
- **THEN** il log conserva il fabbisogno persistito e non lo trasforma in richiesta di nuovi episodi

#### Scenario: Film già presente e logging fallito

- **WHEN** il logging best-effort di un film presente fallisce
- **THEN** l'utente riceve comunque la disponibilità e non viene aperta una richiesta pendente da recuperare

## MODIFIED Requirements

### Requirement: Le richieste chiuse non bloccano nuove richieste

Una riga con `status` `completata` o `declinata` SHALL essere considerata chiusa. La deduplicazione, `getRow`, `/resend`, gli aggiornamenti, l'accodamento e la chiusura dal log SHALL confrontare la coppia `(id, season)`, normalizzando una stagione assente o vuota come richiesta dell'intero contenuto, e SHALL considerare soltanto l’istanza aperta con la stessa coppia tramite operazioni atomiche. Una transizione amministrativa SHALL inoltre verificare request_id e messaggio corrente. Durante una richiesta dell'intero contenuto, il bot SHALL controllare prima la disponibilità Plex e SHALL bloccare la creazione quando il contenuto è presente. Durante una richiesta stagionale, la presenza della serie o della stagione su Plex SHALL NOT bloccare la creazione di una nuova riga quando l'unica riga con la stessa coppia è chiusa.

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
- **THEN** il bot informa l'utente della disponibilità e non crea né modifica una richiesta aperta; per un film registra separatamente il tentativo completato best-effort, mentre per una serie mostra la scheda Plex senza registrare un tentativo già soddisfatto

#### Scenario: Titolo storico completato non più presente su Plex

- **WHEN** un utente richiede un titolo la cui unica riga nel repository autorevole ha `status = 'completata'` ma il titolo non risulta presente nelle librerie Plex autorizzate
- **THEN** il bot crea una nuova riga con stato nuova invece di accodare l'utente alla riga chiusa

#### Scenario: Chiusura con riga storica presente

- **WHEN** esistono per la stessa coppia `(id, season)` una riga chiusa e una aperta e l'admin chiude la richiesta dal log
- **THEN** viene aggiornata solo la riga aperta; la riga storica resta invariata

### Requirement: Comunicazione esplicita dell'esito sconosciuto

Quando Plex restituisce `unknown`, il bot SHALL informare l'utente in linguaggio non tecnico che la disponibilità non è stata verificata e che la richiesta può comunque proseguire. Poiché il controllo avviene soltanto alla conferma, l'avviso SHALL comparire insieme al risultato dell'inoltro e SHALL NOT essere anticipato alla ricerca. Il messaggio SHALL NOT esporre la ragione tecnica, credenziali, URL o configurazione; la creazione e la deduplicazione sullo Sheet SHALL restare fail-open.

#### Scenario: Richiesta creata senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e non esiste una richiesta aperta
- **THEN** il bot registra la richiesta, ricorda che la disponibilità Plex non è stata verificata e conferma l'inoltro soltanto dopo consegna amministrativa verificata; altrimenti indica che l'inoltro non è completato

#### Scenario: Accodamento senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e viene aggiunto a una richiesta aperta
- **THEN** il bot conferma l'accodamento, ricorda che la disponibilità Plex non è stata verificata e, se il log non è consegnato, indica anche l'inoltro da completare
