## ADDED Requirements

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
