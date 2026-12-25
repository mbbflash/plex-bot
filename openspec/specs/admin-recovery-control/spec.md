# admin-recovery-control Specification

## Purpose

Define authorized durable recovery controls that temporarily accelerate admin-log recovery while preserving the existing serialized Google Sheets writer and normal thirty-minute cadence.

## Requirements

### Requirement: Authorized recovery commands

The bot SHALL expose start, stop and status commands in the configured admin chat, accepting bot suffixes for itself. Group commands SHALL require administrator or creator membership; configured channel posts and matching anonymous admin sender-chat posts SHALL be accepted. Other chats and unauthorized members SHALL NOT read or mutate recovery control. Authorization lookup failure SHALL fail closed.

#### Scenario: Administrator starts recovery

- **WHEN** an authorized administrator sends `/verifica_avvia`
- **THEN** the bot persists fast mode, enables its clock rule and requests an initial clock run, then confirms approximately thirty-second recovery

#### Scenario: Unauthorized control

- **WHEN** a user outside the configured admin chat or a non-administrator sends a recovery command
- **THEN** no state or scheduler action occurs

#### Scenario: Stop recovery

- **WHEN** an authorized administrator sends `/verifica_ferma`
- **THEN** normal mode is persisted before the fast clock rule is disabled and thirty-minute recovery is restored

#### Scenario: AWS control failure

- **WHEN** the persisted mode change succeeds but the scheduler update fails
- **THEN** the bot reports incomplete synchronization, stopped-mode ticks remain inert, and repetition or scheduled reconciliation can repair the rule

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

### Requirement: Observable administration

Status SHALL report persisted recovery mode and cadence. Production verification SHALL check control storage, fast-rule state and clock target, normal-rule state and bot target, runtime serialization and deployed application version without sending user messages or fabricating request data.

#### Scenario: Status command

- **WHEN** an authorized administrator sends `/verifica_stato`
- **THEN** the bot reports the active mode and expected interval

### Requirement: Dedicated recovery control card

The bot SHALL publish one canonical recovery control card in the configured admin chat during protected release synchronization and persist its reference on Sheets. Normal mode SHALL show a start button and refresh; fast mode SHALL show a stop button and refresh, along with approximate cadence and automatic completion guidance. Manual transitions, automatic stop, refresh and normal scheduled reconciliation SHALL update the saved card in place. The card SHALL NOT require human posting rights. A verified deleted message SHALL be recreated; other edit failures SHALL NOT cause blind duplicate sends. Buttons SHALL be activated only after reference persistence. Card failure SHALL NOT undo a persisted recovery-mode change.

#### Scenario: Initial publication and repeat release

- **WHEN** a protected release synchronizes the panel with no stored reference
- **THEN** it publishes text, persists the message reference, and activates its buttons; subsequent synchronization edits that message

#### Scenario: Start and stop rendering

- **WHEN** an authorized admin starts or stops recovery from the card
- **THEN** the existing recovery controls run and the same card reflects persisted mode and the matching action button

#### Scenario: Automatic completion

- **WHEN** fast recovery automatically restores normal mode
- **THEN** the existing card shows normal cadence and its start button

#### Scenario: Refresh and failed rendering

- **WHEN** an administrator refreshes a stale card after a rendering failure
- **THEN** its saved message is updated from durable mode without publishing another post

#### Scenario: Deleted card

- **WHEN** normal reconciliation receives a verified message-not-found response for the saved card
- **THEN** a replacement card is durably associated before activation and old callbacks cannot control recovery

#### Scenario: Publication association failure

- **WHEN** saving a newly sent card reference fails
- **THEN** the unassociated message has no active buttons

#### Scenario: Protected verification

- **WHEN** the release verifies the dedicated card
- **THEN** it drains the writer, synchronizes the stored message text/buttons without publishing another post, and restores concurrency one even on failure

#### Scenario: Configured channel name

- **WHEN** the configured admin channel uses a Telegram name or whitespace-padded numeric ID
- **THEN** publication and callback authorization resolve its canonical numeric Telegram chat ID and persist the actual message identity

### Requirement: Authorized canonical panel callbacks

Recovery panel actions SHALL use a distinct callback namespace. The bot SHALL require configured chat identity, exact persisted canonical message identity and current administrator/creator membership for the actor before reading mode or operating controls. Bot actors, ordinary members, other chats, forwarded/copied panels and stale references SHALL be rejected. Authorization or reference lookup failure SHALL fail closed. Valid callbacks SHALL be acknowledged before longer operations; operational failures SHALL retain durable state and attempt visible warning without pretending the operation succeeded.

#### Scenario: Authorized channel administrator

- **WHEN** a current administrator clicks a canonical panel button in the admin channel
- **THEN** the requested start, stop or refresh is processed through the serialized writer

#### Scenario: Unauthorized or stale callback

- **WHEN** a non-admin, wrong chat or stale message attempts a panel callback
- **THEN** the bot acknowledges rejection without reading mode or changing recovery

#### Scenario: Authorization failure

- **WHEN** current member lookup or canonical reference lookup fails
- **THEN** no control action occurs

#### Scenario: Scheduler failure

- **WHEN** a button persists mode but scheduler synchronization fails
- **THEN** the card is refreshed with a synchronization warning when available and later reconciliation can repair the rule
