> **Decisione attuale del progetto — 4 ottobre 2026:** mantenere Google Sheets come archivio operativo e non usare DynamoDB per ora è una scelta intenzionale. L’assenza di DynamoDB non costituisce di per sé un difetto. La soluzione transazionale descritta in questi artefatti resta una variante futura da valutare, non una migrazione approvata. Prima di applicare le attività o sincronizzare i delta, la proposta deve essere ripianificata per l’architettura Sheets attuale oppure deve esserci una nuova decisione esplicita di adottare DynamoDB.

## MODIFIED Requirements

### Requirement: Soft-delete delle richieste chiuse

Quando l'admin chiude una richiesta dal canale di log, il bot SHALL risolvere la singola istanza tramite `request_id` oppure il riferimento legacy univoco e SHALL verificare stato aperto e corrispondenza del messaggio corrente prima di aggiornare esclusivamente quella istanza nel repository autorevole, con proiezione sullo Sheet, impostando `status: 'completata'` (esito "success") o `status: 'declinata'` (esito "deny") invece di cancellarla. Per una richiesta dell'intero contenuto `season` SHALL essere vuota. Le notifiche agli utenti in attesa e l'aggiornamento del messaggio nel canale di log SHALL includere `Sxx` per una richiesta stagionale.

#### Scenario: Richiesta stagionale completata

- **WHEN** l'admin preme "success" sul messaggio corrente della richiesta `(id, season = 3)`
- **THEN** soltanto quella riga resta nel repository e viene proiettata sullo Sheet con `status = 'completata'` e tutti i relativi utenti ricevono una notifica che identifica `S03`

#### Scenario: Richiesta dell'intero contenuto declinata

- **WHEN** l'admin preme "deny" sul messaggio corrente di una richiesta senza stagione
- **THEN** la riga aperta con lo stesso `id` e `season` vuota resta nel repository e viene proiettata sullo Sheet con `status = 'declinata'` e tutti i relativi utenti ricevono la notifica di declino

#### Scenario: Due stagioni aperte dello stesso titolo

- **WHEN** esistono richieste aperte per `S03` e `S04` dello stesso `id` e l'admin completa `S04`
- **THEN** lo stato e il messaggio di `S03` restano invariati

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
- **THEN** il bot informa l'utente della disponibilità e non crea una nuova riga né lo accoda a una richiesta

#### Scenario: Titolo storico completato non più presente su Plex

- **WHEN** un utente richiede un titolo la cui unica riga nel repository autorevole ha `status = 'completata'` ma il titolo non risulta presente nelle librerie Plex autorizzate
- **THEN** il bot crea una nuova riga con stato nuova invece di accodare l'utente alla riga chiusa

#### Scenario: Chiusura con riga storica presente

- **WHEN** esistono per la stessa coppia `(id, season)` una riga chiusa e una aperta e l'admin chiude la richiesta dal log
- **THEN** viene aggiornata solo la riga aperta; la riga storica resta invariata
