## ADDED Requirements

### Requirement: Durable admin delivery state

The Sheets row SHALL retain delivery_status pending/sending/delivered/failed, attempts, next retry and log context separately from functional status. Creation SHALL save pending with the request. Forwarding success SHALL require persisted reference, activated keyboard and saved delivered state; otherwise feedback SHALL say registered but forwarding incomplete. Closed/satisfied history SHALL NOT be recovered as open requests.

#### Scenario: Send failure

- **WHEN** the request is saved but log delivery fails
- **THEN** the same row remains recoverable and feedback says forwarding pending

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

A minute EventBridge schedule SHALL invoke the same bot function through serialization, processing at most one due row. Bookkeeping SHALL be saved before API calls, with 1/2/4/8-minute backoff and five attempts per automatic cycle. Cold starts SHALL resume pending/interrupted work after its due time. Failed work SHALL be retained and emit sanitized CloudWatch metrics feeding an alarm independent of Telegram. Explicit confirmation/join/resend SHALL permit a fresh limited cycle; duplicate redelivery SHALL NOT reset exhaustion automatically.

#### Scenario: Interrupted attempt

- **WHEN** sending is interrupted and next retry time has passed
- **THEN** recovery rereads the same instance and repairs outstanding delivery

#### Scenario: Exhaustion

- **WHEN** five attempts fail
- **THEN** state stays failed, automatic retries stop and a failure metric feeds the alarm

#### Scenario: Duplicate callback

- **WHEN** an already persisted callback is redelivered for an open pending request
- **THEN** delivery may be repaired without another instance or membership mutation

### Requirement: Reproducible context and visible delivery

The row SHALL preserve initial log kind, coverage and observation timestamp. Retry/join/resend SHALL render saved context and current users/status without inferring intent from fresh Plex data. Legacy missing context SHALL be labeled legacy/unavailable. History SHALL show forwarding pending/failed separately. Satisfied-movie logging SHALL remain independent and best-effort.

#### Scenario: Seasonal recovery

- **WHEN** a seasonal row is recovered after restart
- **THEN** its saved kind/coverage/observation time are retained with current user count

#### Scenario: Legacy context

- **WHEN** a legacy seasonal row has no context
- **THEN** its log labels legacy intent and unavailable coverage without inventing episodes

#### Scenario: Pending history

- **WHEN** history contains incomplete forwarding
- **THEN** it shows functional status and pending forwarding explicitly

## MODIFIED Requirements

### Requirement: Comunicazione esplicita dell'esito sconosciuto

Quando Plex restituisce `unknown`, il bot SHALL informare l'utente in linguaggio non tecnico che la disponibilità non è stata verificata e che la richiesta può comunque proseguire. Poiché il controllo avviene soltanto alla conferma, l'avviso SHALL comparire insieme al risultato dell'inoltro e SHALL NOT essere anticipato alla ricerca. Il messaggio SHALL NOT esporre la ragione tecnica, credenziali, URL o configurazione; la creazione e la deduplicazione sullo Sheet SHALL restare fail-open.

#### Scenario: Richiesta creata senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e non esiste una richiesta aperta
- **THEN** il bot registra la richiesta, ricorda che la disponibilità Plex non è stata verificata e conferma l'inoltro solo dopo consegna amministrativa verificata; altrimenti indica che l'inoltro è ancora pendente

#### Scenario: Accodamento senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e viene aggiunto a una richiesta aperta
- **THEN** il bot conferma l'accodamento, ricorda che la disponibilità Plex non è stata verificata e segnala anche l'inoltro pendente se il log non è ancora consegnato
