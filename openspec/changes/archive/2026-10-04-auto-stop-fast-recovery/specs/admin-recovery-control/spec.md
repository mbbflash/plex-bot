## MODIFIED Requirements

### Requirement: Durable bounded fast recovery

Control state SHALL survive cold starts on Sheets. The bot SHALL claim numbered thirty-second tick windows before request processing, accept each window at most once, reject duplicate/stale/stopped ticks, and process at most one due request per accepted tick through the existing single-writer boundary. Delivery timing SHALL be best-effort, without a hard deadline or exact inter-call interval. The clock SHALL carry no application credentials and SHALL NOT access Sheets. Fast mode SHALL remain active until an authorized stop or a successful fast tick confirms no automatically retryable open deliveries remain, including future-due retries. On automatic completion the bot SHALL persist normal mode before disabling the fast rule. Storage failure or unavailable backlog inspection SHALL NOT be treated as completion; normal mode SHALL disable the fast rule.

#### Scenario: Cold start and duplicate tick

- **WHEN** a clock tick is redelivered after a cold start within thirty seconds of the last persisted claim
- **THEN** the bot does not process another request

#### Scenario: In-flight tick after stop

- **WHEN** an old clock run invokes the bot after normal mode was persisted
- **THEN** the invocation performs no request recovery

#### Scenario: Normal mode

- **WHEN** recovery is in normal mode
- **THEN** only the existing thirty-minute recovery schedule processes background work and the fast rule is disabled

#### Scenario: Backlog drained

- **WHEN** a successful fast tick confirms only delivered, closed or exhausted failed rows remain
- **THEN** normal mode is persisted, the fast rule is disabled and thirty-minute recovery continues

#### Scenario: Retry waiting

- **WHEN** no row is due now but an open retryable delivery has a future retry timestamp
- **THEN** fast mode remains active

#### Scenario: Backlog inspection failure

- **WHEN** backlog inspection fails or is unavailable
- **THEN** the controller retains fast mode rather than declaring completion
