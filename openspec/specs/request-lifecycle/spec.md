# request-lifecycle Specification

## Purpose

Definire il ciclo di vita delle richieste nel database: gli esiti finali vengono registrati con soft-delete invece di cancellare le righe, preservando lo storico senza bloccare nuove richieste.

## Requirements

### Requirement: Soft-delete delle richieste chiuse

Quando l'admin chiude una richiesta dal canale di log, il bot SHALL risolvere la singola istanza tramite `request_id` oppure il riferimento legacy univoco e SHALL verificare stato aperto e corrispondenza del messaggio corrente nel writer seriale prima di aggiornare esclusivamente quella riga, impostando `status: 'completata'` (esito "success") o `status: 'declinata'` (esito "deny") invece di cancellarla. Per una richiesta dell'intero contenuto `season` SHALL essere vuota. Gli avvisi e la scheda nel canale di log SHALL indicare la stagione di una richiesta stagionale.

#### Scenario: Richiesta stagionale completata

- **WHEN** l'admin preme "✅ Aggiunto" sul messaggio corrente della richiesta `(id, season = 3)`
- **THEN** soltanto quella riga resta nel database con `status = 'completata'` e tutti i relativi utenti ricevono un avviso che indica la stagione 3

#### Scenario: Richiesta dell'intero contenuto declinata

- **WHEN** l'admin preme "❌ Rifiuta" e conferma sul messaggio corrente di una richiesta senza stagione
- **THEN** la riga aperta con lo stesso `id` e `season` vuota resta nel database con `status = 'declinata'` e tutti i relativi utenti ricevono la notifica di declino

#### Scenario: Due stagioni aperte dello stesso titolo

- **WHEN** esistono richieste aperte per `S03` e `S04` dello stesso `id` e l'admin completa `S04`
- **THEN** lo stato e il messaggio di `S03` restano invariati

### Requirement: Le richieste chiuse non bloccano nuove richieste

Una riga con `status` `completata`, `declinata` o `annullata` SHALL essere chiusa. Creazione, accodamento e `/resend` SHALL considerare soltanto la riga aperta con la stessa coppia `(id, season)`, dove una stagione vuota indica l'intero contenuto. Dopo la selezione, ogni aggiornamento SHALL indirizzare l'istanza esatta tramite la sua identità. Una riga chiusa SHALL NOT impedire una nuova richiesta quando Plex non ha ciò che la persona chiede.

#### Scenario: Accodamento alla stessa stagione

- **WHEN** esiste una richiesta aperta `(id, season = 3)` e un'altra persona chiede la stessa stagione
- **THEN** il bot aggiunge la persona a quella riga invece di crearne una nuova

#### Scenario: Stagioni diverse dello stesso titolo

- **WHEN** esiste una richiesta aperta `(id, season = 3)` e una persona chiede la stagione 4
- **THEN** il bot crea o aggiorna soltanto la richiesta `(id, season = 4)`

#### Scenario: Titolo completato ancora su Plex

- **WHEN** una persona conferma un film con una riga storica `completata` ed è ancora su Plex
- **THEN** il bot dice che c'è già e non crea righe

#### Scenario: Titolo completato non più su Plex

- **WHEN** l'unica riga di un film è `completata` e il film non è più su Plex
- **THEN** il bot crea una nuova riga aperta senza modificare quella chiusa

#### Scenario: Chiusura con riga storica presente

- **WHEN** esistono una riga chiusa e una aperta per la stessa coppia e l'admin chiude la richiesta
- **THEN** viene aggiornata solo la riga aperta

### Requirement: Stati canonici delle richieste

Il sistema SHALL riconoscere cinque stati, cioè vuoto (nuova), `attesa`, `completata`, `declinata` e `annullata`. Gli ultimi tre SHALL essere definitivi. `annullata` SHALL indicare che l'ultima persona in attesa ha rinunciato.

#### Scenario: Ultima persona che rinuncia

- **WHEN** l'unica persona in attesa annulla la richiesta
- **THEN** la riga resta nello storico come `annullata` e nessuno riceve un avviso di rifiuto

#### Scenario: Richiesta in pausa

- **WHEN** una richiesta è in stato `attesa`
- **THEN** resta aperta e può ancora essere completata, rifiutata o annullata

### Requirement: Metadati salvati con la richiesta

Una nuova richiesta SHALL salvare titolo, anno e tipo della scheda confermata, senza un'altra ricerca. I campi SHALL restare opzionali per leggere le righe storiche e SHALL NOT essere inventati. Il bot SHALL cercare il titolo e il tipo delle righe che non li hanno su IMDb e, se non risponde, su TMDB quando è attivo, e SHALL salvarli una volta con la data della ricerca, senza cambiare altri campi né avvisare qualcuno. Se un catalogo risponde ma non riconosce l'ID, il bot SHALL richiederlo dopo trenta giorni.

#### Scenario: Nuova richiesta

- **WHEN** la persona conferma un titolo con anno
- **THEN** la riga conserva titolo, anno e tipo mostrati

#### Scenario: Titolo recuperato

- **WHEN** una riga storica ha soltanto l'IMDb ID e un catalogo lo riconosce
- **THEN** al giro dei trenta minuti la riga conserva titolo, tipo e data della ricerca e il resto non cambia

#### Scenario: Riga storica senza titolo

- **WHEN** una riga storica ha soltanto l'IMDb ID e nessun catalogo lo riconosce
- **THEN** la scheda amministrativa mostra l'ID con il link alla pagina IMDb
- **AND** il bot richiede l'ID dopo trenta giorni, non a ogni giro

### Requirement: Avvisi dell'esito a chi aspetta

Quando una richiesta viene completata, messa in pausa o rifiutata, il bot SHALL avvisare ogni persona che aspetta, indicando titolo ed eventuale stagione. Gli avvisi SHALL essere salvati con il cambio di stato e inviati una volta ciascuno: cinque subito, gli altri in esecuzioni successive di al massimo 25. L'invito a donare SHALL comparire solo a richiesta completata e con `DONATION_URL` configurata.

#### Scenario: Richiesta completata

- **WHEN** l'admin completa una richiesta con dodici persone in attesa
- **THEN** tutte ricevono un avviso senza aspettare il giro dei trenta minuti

#### Scenario: Richiesta rifiutata

- **WHEN** l'admin rifiuta una richiesta
- **THEN** l'avviso spiega perché di solito succede e, se configurato, offre un contatto

#### Scenario: Riavvio durante gli avvisi

- **WHEN** il processo riparte dopo aver avvisato una parte delle persone
- **THEN** prosegue con le altre senza ripetere gli avvisi già registrati come consegnati

#### Scenario: Telegram chiede di aspettare

- **WHEN** Telegram risponde con un'attesa obbligatoria
- **THEN** il bot riprova dopo quel tempo senza contarlo come tentativo fallito

#### Scenario: Persona non raggiungibile o esclusa

- **WHEN** chi aspetta ha bloccato il bot o non ha più accesso
- **THEN** il bot non insiste e gli altri ricevono il loro avviso

### Requirement: Scheda unica nel canale amministrativo

Creazione, accodamento, recupero e `/resend` SHALL usare lo stesso formato. La scheda aperta SHALL iniziare con icona, titolo collegato a IMDb, anno ed eventuale stagione, e SHALL riportare chi ha chiesto, quante altre persone aspettano, che cosa manca, che cosa si sapeva di Plex e lo stato. La scheda chiusa SHALL conservare il titolo e dire l'esito in una riga, senza pulsanti. I dati scritti dalle persone SHALL essere testo semplice.

#### Scenario: Richiesta stagionale

- **WHEN** due persone chiedono la stessa stagione in italiano
- **THEN** la scheda mostra titolo e stagione, chi l'ha chiesta e una sola riga per l'esigenza comune

#### Scenario: Richiesta chiusa

- **WHEN** la richiesta viene completata
- **THEN** la scheda resta riconoscibile dal titolo e non ha più pulsanti

#### Scenario: Chiusura da un messaggio reinviato

- **WHEN** un admin usa i pulsanti di una scheda prodotta da `/resend`
- **THEN** il sistema modifica la stessa istanza e la scheda sostituita non può più farlo

### Requirement: Instradamento delle callback

Una callback del canale amministrativo SHALL essere soltanto un'azione amministrativa e SHALL NOT avviare il percorso degli utenti. Una callback di un'altra chat SHALL NOT cambiare lo stato di una richiesta come amministratore. Ogni callback SHALL ricevere una risposta, anche in caso di errore.

#### Scenario: Pulsante utente nel canale amministrativo

- **WHEN** nel canale arriva una callback del percorso degli utenti
- **THEN** il sistema non crea né modifica richieste

#### Scenario: Azione amministrativa da una chat privata

- **WHEN** una persona invia dalla chat privata i dati di un pulsante amministrativo
- **THEN** nessuna richiesta cambia

#### Scenario: Errore durante un'azione

- **WHEN** l'elaborazione di un pulsante fallisce
- **THEN** la persona riceve un avviso invece di restare in attesa

### Requirement: Identità immutabile della richiesta

Ogni nuova istanza SHALL avere un `request_id` immutabile e univoco, distinto dalla chiave funzionale `(IMDb ID, season)`. Una richiesta riaperta SHALL ricevere un nuovo ID. Gli aggiornamenti di stato, metadati e riferimento amministrativo SHALL indirizzare l'istanza esatta. Per le righe legacy prive di `request_id`, un aggiornamento SHALL usare un riferimento chat/messaggio univoco oppure la combinazione univoca di IMDb ID, stagione e timestamp dell'istanza, senza scegliere arbitrariamente tra righe ambigue.

#### Scenario: Riapertura dello stesso contenuto

- **WHEN** una richiesta viene chiusa e successivamente viene creata una richiesta per la stessa chiave
- **THEN** le due istanze hanno ID diversi e un'azione riferita alla prima non modifica la seconda

#### Scenario: Due stagioni e serie intera

- **WHEN** esistono richieste per una serie intera, S01 e S02 dello stesso IMDb ID
- **THEN** ogni istanza ha un ID distinto e un aggiornamento per ID non altera le altre

### Requirement: Validazione del messaggio amministrativo corrente

Prima di applicare una transizione il bot SHALL verificare che chi ha premuto il pulsante amministri la chat e che l'istanza sia aperta e che chat e messaggio della callback coincidano con il riferimento amministrativo corrente. Un mismatch SHALL NOT modificare richieste o notificare richiedenti. `/resend` SHALL sostituire il riferimento della stessa istanza; dopo la sostituzione i pulsanti precedenti SHALL essere innocui anche se ancora visibili. Una callback su uno stato già applicato SHALL NOT ripetere la transizione.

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

### Requirement: Durable admin delivery state

The request row SHALL retain delivery_status pending/sending/delivered/failed, attempts, next retry and log context separately from functional status. Creation SHALL save pending with the request. The delivered state SHALL require a persisted reference and an activated keyboard. A delivery failure SHALL NOT turn a saved request into an error for the person. Closed requests SHALL NOT be recovered as open ones.

#### Scenario: Send failure

- **WHEN** the request is saved but log delivery fails
- **THEN** the person is told that the request is registered and the same row remains recoverable

#### Scenario: Activation failure

- **WHEN** reference is saved but activation fails
- **THEN** recovery repairs the known reference without another send

### Requirement: Canonical delivery protocol

Create, join, recovery and resend SHALL share one renderer/service inside the single writer. New text SHALL be sent without buttons; buttons SHALL activate only after exact-instance association. Known references SHALL be repaired without resending. Explicit resend SHALL preserve old reference until replacement association. Unknown Telegram sends MAY leave inert copies but SHALL NOT create multiple valid admin panels.

#### Scenario: Unknown send outcome

- **WHEN** Telegram accepts a send but no reference reaches the bot
- **THEN** a retry may send a copy and the unknown copy has no admin buttons

#### Scenario: Failed replacement association

- **WHEN** resend cannot persist its newly sent reference
- **THEN** the old reference remains canonical and the new message has no buttons

### Requirement: Persisted bounded recovery

A Cloudflare cron trigger running every 30 minutes SHALL use the same bot instance through serialization, processing at most one due row in normal mode. Authorized fast mode SHALL use the same serialized writer for approximately thirty-second recovery opportunities and SHALL suppress duplicate normal scheduled processing. Bookkeeping SHALL be saved before API calls, with 1/2/4/8-minute minimum retry waits and five attempts per automatic cycle. Scheduled recovery SHALL execute eligible work on a subsequent scheduled tick. Restarts SHALL resume pending/interrupted work after its due time. Failed work SHALL be retained and write a sanitized log line and an alert in the admin channel. Explicit confirmation/join/resend SHALL permit a fresh limited cycle; duplicate redelivery SHALL NOT reset exhaustion automatically.

#### Scenario: Interrupted attempt

- **WHEN** sending is interrupted and next retry time has passed
- **THEN** recovery rereads the same instance and repairs outstanding delivery

#### Scenario: Exhaustion

- **WHEN** five attempts fail
- **THEN** state stays failed, automatic retries stop and the admin channel is told

#### Scenario: Duplicate callback

- **WHEN** an already persisted callback is redelivered for an open pending request
- **THEN** delivery may be repaired without another instance or membership mutation

#### Scenario: Thirty-minute recovery cadence

- **WHEN** background recovery is in normal mode
- **THEN** the cron trigger uses the serialized bot every 30 minutes and processes at most one eligible row per execution

#### Scenario: Fast recovery cadence

- **WHEN** an authorized administrator enables fast recovery
- **THEN** the same writer accepts each numbered thirty-second recovery window at most once and processes at most one due row per accepted tick

### Requirement: Reproducible context

The row SHALL preserve what was asked and what Plex reported when the request was made. Retry, join and resend SHALL render that saved context with current users and status, without inferring intent from fresh Plex data.

#### Scenario: Seasonal recovery

- **WHEN** a seasonal row is recovered after restart
- **THEN** its saved needs and coverage are retained with the current user count

#### Scenario: Earlier row without details

- **WHEN** a seasonal row saved by an earlier version has no episode details
- **THEN** its card asks for the whole season without inventing episodes or coverage
