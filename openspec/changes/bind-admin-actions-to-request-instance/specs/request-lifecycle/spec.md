## ADDED Requirements

### Requirement: Identità immutabile della richiesta

Ogni nuova istanza SHALL avere un `request_id` immutabile e univoco, distinto dalla chiave funzionale `(IMDb ID, season)`. Una richiesta riaperta SHALL ricevere un nuovo ID. Gli aggiornamenti di stato, metadati e riferimento amministrativo SHALL indirizzare l'istanza esatta. Lo storico e i tentativi di film già soddisfatti SHALL conservare identità distinte.

#### Scenario: Riapertura dello stesso contenuto

- **WHEN** una richiesta viene chiusa e successivamente viene creata una richiesta per la stessa chiave
- **THEN** le due istanze hanno ID diversi e un'azione riferita alla prima non modifica la seconda

#### Scenario: Due stagioni e serie intera

- **WHEN** esistono richieste per una serie intera, S01 e S02 dello stesso IMDb ID
- **THEN** ogni istanza ha un ID distinto e un aggiornamento per ID non altera le altre

### Requirement: Validazione del messaggio amministrativo corrente

Prima di applicare una transizione il bot SHALL verificare che l'istanza sia aperta e che chat e messaggio della callback coincidano con il riferimento amministrativo corrente. Un mismatch SHALL NOT modificare richieste o notificare richiedenti. `/resend` SHALL sostituire il riferimento della stessa istanza; dopo la sostituzione i pulsanti precedenti SHALL essere innocui anche se ancora visibili. Una callback su uno stato già applicato SHALL NOT ripetere la transizione.

#### Scenario: Messaggio sostituito da resend

- **WHEN** il riferimento corrente è il messaggio 200 e l'admin preme un pulsante del messaggio 100
- **THEN** il bot segnala che il pulsante non è più valido senza aggiornare stato o inviare notifiche ai richiedenti

#### Scenario: Vecchio log dopo una riapertura

- **WHEN** una nuova istanza della stessa chiave è aperta e arriva una callback dell'istanza precedente
- **THEN** nessuna istanza viene modificata

#### Scenario: Fallimento del salvataggio durante resend

- **WHEN** il nuovo messaggio viene pubblicato ma il nuovo riferimento non viene persistito
- **THEN** il precedente rimane canonico e il nuovo messaggio non può modificare la richiesta

### Requirement: Compatibilità sicura dei pulsanti amministrativi legacy

Una callback legacy senza `request_id` SHALL essere accettata soltanto se chat e messaggio identificano univocamente una riga aperta persistita e la chiave nel testo coincide. In assenza di riferimento o in caso di ambiguità il bot SHALL richiedere rigenerazione del log senza scegliere la prima riga aperta del titolo. Le nuove callback SHALL includere l'identità dell'istanza e SHALL restare entro 64 byte.

#### Scenario: Legacy con riferimento corretto

- **WHEN** un vecchio pulsante success appartiene al messaggio persistito di una sola richiesta aperta
- **THEN** il bot può completare soltanto quella istanza, preservando la compatibilità

#### Scenario: Legacy senza riferimento affidabile

- **WHEN** il testo contiene IMDb e stagione ma nessuna riga aperta ha quel riferimento amministrativo univoco
- **THEN** il bot non chiude alcuna richiesta e indica di rigenerare il messaggio

## MODIFIED Requirements

### Requirement: Soft-delete delle richieste chiuse

Quando l'admin chiude una richiesta dal canale di log, il bot SHALL risolvere la singola istanza tramite `request_id` oppure il riferimento legacy univoco e SHALL verificare stato aperto e corrispondenza del messaggio corrente prima di aggiornare esclusivamente quella riga sullo Sheet, impostando `status: 'completata'` (esito "success") o `status: 'declinata'` (esito "deny") invece di cancellarla. Per una richiesta dell'intero contenuto `season` SHALL essere vuota. Le notifiche agli utenti in attesa e l'aggiornamento del messaggio nel canale di log SHALL includere `Sxx` per una richiesta stagionale.

#### Scenario: Richiesta stagionale completata

- **WHEN** l'admin preme "success" sul messaggio corrente della richiesta `(id, season = 3)`
- **THEN** soltanto quella riga resta sullo Sheet con `status = 'completata'` e tutti i relativi utenti ricevono una notifica che identifica `S03`

#### Scenario: Richiesta dell'intero contenuto declinata

- **WHEN** l'admin preme "deny" sul messaggio corrente di una richiesta senza stagione
- **THEN** la riga aperta con lo stesso `id` e `season` vuota resta sullo Sheet con `status = 'declinata'` e tutti i relativi utenti ricevono la notifica di declino

#### Scenario: Due stagioni aperte dello stesso titolo

- **WHEN** esistono richieste aperte per `S03` e `S04` dello stesso `id` e l'admin completa `S04`
- **THEN** lo stato e il messaggio di `S03` restano invariati

### Requirement: Formato unico del messaggio nel canale di log

Il sistema SHALL comporre il messaggio di una richiesta nel canale di log con un unico formato, sia alla creazione, sia quando un utente si aggiunge a una richiesta esistente, sia con `/resend`. Il messaggio SHALL contenere, in quest'ordine:

- `Creatore: @<username>`;
- `Richiede: <URL IMDb italiano>`;
- `Stagione: Sxx`, solo per le richieste stagionali;
- `Tipo: …` e `Copertura Plex: …`, solo quando il controllo Plex della richiesta li ha prodotti;
- `Utenti in attesa: <n>`;
- `Stato: <etichetta>`;
- `Riferimento: <request_id>`, per i messaggi nuovi.

Il pannello amministrativo SHALL usare il request_id della callback e verificare il riferimento del messaggio corrente. Il testo SHALL essere usato per IMDb e stagione soltanto nel percorso legacy, insieme al controllo univoco del riferimento persistito.

#### Scenario: Reinvio di una richiesta stagionale

- **WHEN** un admin usa `/resend tt0903747 S03` per una richiesta aperta
- **THEN** il messaggio nel log contiene le righe `Creatore`, `Richiede`, `Stagione: S03`, `Utenti in attesa` e `Stato`, nello stesso ordine usato alla creazione

#### Scenario: Chiusura da un messaggio reinviato

- **WHEN** un admin preme un pulsante di stato sotto un messaggio prodotto da `/resend`
- **THEN** il sistema individua la stessa istanza aperta tramite il nuovo riferimento corrente; il messaggio originale sostituito non può più modificarla
