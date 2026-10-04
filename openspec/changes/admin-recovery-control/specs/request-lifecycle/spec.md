## MODIFIED Requirements

### Requirement: Persisted bounded recovery

An EventBridge schedule running every 30 minutes SHALL invoke the same bot function through serialization, processing at most one due row in normal mode. Authorized fast mode SHALL use the same serialized writer for approximately thirty-second recovery opportunities and SHALL suppress duplicate normal scheduled processing. Bookkeeping SHALL be saved before API calls, with 1/2/4/8-minute minimum retry waits and five attempts per automatic cycle. Scheduled recovery SHALL execute eligible work on a subsequent scheduled tick. Cold starts SHALL resume pending/interrupted work after its due time. Failed work SHALL be retained and emit sanitized CloudWatch metrics feeding an alarm independent of Telegram. Explicit confirmation/join/resend SHALL permit a fresh limited cycle; duplicate redelivery SHALL NOT reset exhaustion automatically.

#### Scenario: Interrupted attempt

- **WHEN** sending is interrupted and next retry time has passed
- **THEN** recovery rereads the same instance and repairs outstanding delivery

#### Scenario: Exhaustion

- **WHEN** five attempts fail
- **THEN** state stays failed, automatic retries stop and a failure metric feeds the alarm

#### Scenario: Duplicate callback

- **WHEN** an already persisted callback is redelivered for an open pending request
- **THEN** delivery may be repaired without another instance or membership mutation

#### Scenario: Thirty-minute recovery cadence

- **WHEN** background recovery is in normal mode
- **THEN** the rule invokes the serialized bot every 30 minutes and processes at most one eligible row per execution

#### Scenario: Fast recovery cadence

- **WHEN** an authorized administrator enables fast recovery
- **THEN** the same writer accepts each numbered thirty-second recovery window at most once and processes at most one due row per accepted tick
