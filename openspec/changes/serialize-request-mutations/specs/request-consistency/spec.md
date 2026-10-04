> **Decisione attuale del progetto — 4 ottobre 2026:** mantenere Google Sheets come archivio operativo e non usare DynamoDB per ora è una scelta intenzionale. L’assenza di DynamoDB non costituisce di per sé un difetto. La soluzione transazionale descritta in questi artefatti resta una variante futura da valutare, non una migrazione approvata. Prima di applicare le attività o sincronizzare i delta, la proposta deve essere ripianificata per l’architettura Sheets attuale oppure deve esserci una nuova decisione esplicita di adottare DynamoDB.

## ADDED Requirements

### Requirement: Mutazione atomica per chiave funzionale

Il repository autorevole SHALL garantire al massimo una istanza aperta per `(IMDb ID normalizzato, stagione normalizzata o contenuto intero)`, anche tra processi distinti. Creazione, accodamento e chiusura SHALL essere condizionali allo stato autorevole e SHALL restituire l'esito effettivamente persistito. Un conflitto SHALL causare rilettura e retry limitato oppure un errore recuperabile, mai una conferma falsa.

#### Scenario: Conferme contemporanee

- **WHEN** due utenti confermano contemporaneamente lo stesso film, la stessa serie intera o la stessa stagione da processi diversi
- **THEN** esiste una sola istanza aperta per chiave contenente entrambi gli utenti

#### Scenario: Stagioni differenti

- **WHEN** due utenti richiedono S01 e S02 oppure una serie intera e S01
- **THEN** le chiavi rimangono indipendenti e possono produrre istanze aperte distinte

#### Scenario: Due iscrizioni concorrenti

- **WHEN** due nuovi utenti si accodano contemporaneamente alla stessa istanza
- **THEN** entrambi vengono conservati una sola volta e il conteggio deriva dall'insieme persistito

#### Scenario: Join contro chiusura

- **WHEN** un join e una chiusura competono sulla stessa versione
- **THEN** l'ordine atomico determina se l'utente appartiene all'istanza chiusa o a una successiva richiesta consentita, senza confermare l'iscrizione a un'istanza già chiusa

#### Scenario: Due chiusure concorrenti

- **WHEN** due admin richiedono esiti diversi sulla stessa istanza aperta
- **THEN** soltanto una transizione terminale viene committata e soltanto il vincitore avvia le relative notifiche

### Requirement: Idempotenza persistente delle azioni

Il sistema SHALL registrare l'identificativo e l'esito di ogni azione Telegram che muta le richieste nella stessa transazione della mutazione. Una riconsegna SHALL restituire lo stesso esito senza duplicare utenti, istanze o transizioni, anche dopo un cold start o la chiusura dell'istanza. Gli identificativi delle azioni SHALL essere conservati senza scadenza nella prima versione. Un nuovo clic distinto SHALL restare una nuova azione.

#### Scenario: Risposta di scrittura persa

- **WHEN** una transazione è committata ma la risposta di rete si perde e l'azione viene ripetuta
- **THEN** il repository rilegge l'esito persistito e non ripete la mutazione

#### Scenario: Riconsegna dopo chiusura

- **WHEN** una vecchia callback di creazione viene riconsegnata dopo che la richiesta è stata completata
- **THEN** non viene creata una nuova istanza

### Requirement: Fonte autorevole e proiezione recuperabile

Il sistema SHALL leggere e modificare lo stato operativo in DynamoDB. Ogni mutazione SHALL registrare atomicamente il lavoro necessario a proiettarla su Google Sheets. La proiezione SHALL essere riconciliabile per `request_id`, preservare lo storico e non applicare una versione precedente sopra una successiva. Un errore Sheets SHALL NOT annullare o nascondere una mutazione committata. Le modifiche manuali dello Sheet SHALL NOT essere importate implicitamente nello stato operativo.

#### Scenario: Foglio indisponibile

- **WHEN** una richiesta viene committata mentre Google Sheets non risponde
- **THEN** la richiesta è consultabile dal bot e la proiezione rimane pendente fino al recupero

#### Scenario: Eventi di proiezione fuori ordine

- **WHEN** un evento relativo a una versione vecchia viene elaborato dopo una versione nuova
- **THEN** il worker proietta lo stato autorevole corrente e non ripristina utenti o stati obsoleti

#### Scenario: Append ambiguo al foglio

- **WHEN** la risposta a un append si perde
- **THEN** il worker ricerca e riconcilia la riga per ID prima di riprovare, senza creare una seconda istanza operativa

### Requirement: Migrazione verificabile dello storico

Il passaggio al repository autorevole SHALL preservare ID, chiavi, utenti, timestamp, stati, metadati e riferimenti amministrativi. L'importazione SHALL essere idempotente e SHALL bloccare lo switch in presenza di più istanze aperte della stessa chiave non riconciliate. Durante lo snapshot finale SHALL esserci un solo writer autorizzato. Il rollback SHALL riconciliare lo stato successivo allo switch prima di riattivare il writer precedente.

#### Scenario: Duplicati preesistenti

- **WHEN** il dry-run rileva due righe aperte per la stessa chiave
- **THEN** produce un report e impedisce lo switch senza fondere o cancellare righe automaticamente

#### Scenario: Importazione ripetuta

- **WHEN** lo stesso snapshot con identità stabili viene importato due volte
- **THEN** conteggi e identità rimangono invariati
