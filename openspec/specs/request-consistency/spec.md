# request-consistency Specification

## Purpose

Define serialized request mutations and durable action recognition in the bot database, including the single-writer topology and explicit storage limits.

## Requirements

### Requirement: Serialized operational writer

The system SHALL run as one Durable Object instance and SHALL serialize whole bot updates and request read-modify-write operations. No other writer SHALL reach its database, except the protected maintenance commands that run inside the same instance.

#### Scenario: Concurrent confirmations

- **WHEN** two users confirm the same key through the supported writer
- **THEN** the updates run sequentially and one open instance contains both users

#### Scenario: Independent keys

- **WHEN** requests target different seasons or whole-series versus a season
- **THEN** their functional keys remain distinct

#### Scenario: Failed operation

- **WHEN** an operation rejects
- **THEN** the queue releases and the next update can run without a false success for the rejected operation

### Requirement: Durable callback action recognition

The system SHALL persist callback IDs in action_ids on the same row write as create, join or status change and SHALL look them up across closed history. Blank legacy cells SHALL mean no recorded actions. Each request SHALL keep its last 200 actions, dropping only the oldest. Invalid cells or size limits SHALL fail without any other truncation. An already recorded action SHALL NOT create another instance, add another user or repeat a transition after a restart or closure. A distinct click SHALL remain a distinct action.

#### Scenario: Redelivery after closure

- **WHEN** a creation callback already recorded on a closed row is delivered again after a restart
- **THEN** no new instance or log is created

#### Scenario: Redelivery while the request is open

- **WHEN** Telegram delivers again an update whose request was already saved
- **THEN** the request keeps one row, one card and one entry for that person

### Requirement: Persisted membership and guarded state

Joins SHALL reread exact instance and open state, persist a unique set of user IDs and return the resulting record for user counts. Closed rows SHALL NOT acquire users or change terminal state. Administrative state and callback ID SHALL be saved together. Metadata and references SHALL retain exact-instance targeting.

#### Scenario: Two joins

- **WHEN** two new users join through the supported writer
- **THEN** both are persisted once and the displayed count comes from persisted membership

#### Scenario: Join after closure

- **WHEN** an exact-instance join reaches a row already closed
- **THEN** it fails without an enrollment confirmation

#### Scenario: Repeated administrative transition

- **WHEN** an action has already been recorded or the row is closed
- **THEN** no second transition or requester notification is initiated

### Requirement: Storage limits

Cells that grow with use SHALL be limited to 40,000 characters, so that they fit in the Google Sheets copy. Exceeding a limit SHALL cause an error instead of a silent truncation.

#### Scenario: Database unavailable

- **WHEN** storage cannot be read or a write fails
- **THEN** no success is confirmed and the caller receives an error
