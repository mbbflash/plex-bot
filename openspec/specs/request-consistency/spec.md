# request-consistency Specification

## Purpose

Define serialized request mutations and durable action recognition with Google Sheets as the operational store, including the supported single-writer topology and explicit storage limitations.

## Requirements

### Requirement: Serialized operational writer

The system SHALL keep Google Sheets authoritative and serialize whole bot updates and request read-modify-write operations. Production SHALL reserve one simultaneous invocation for the single bot function. The supported topology SHALL exclude independent writers and concurrent manual edits. This SHALL NOT be described as a distributed Sheets transaction.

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

The system SHALL persist callback IDs in action_ids on the same row write as create, join or status change and SHALL look them up across closed history. Blank legacy cells SHALL mean no recorded actions. Each request SHALL keep its last 200 actions, dropping only the oldest. Invalid cells or size limits SHALL fail without any other truncation. An already recorded action SHALL NOT create another instance, add another user or repeat a transition after cold start or closure. A distinct click SHALL remain a distinct action.

#### Scenario: Redelivery after closure

- **WHEN** a creation callback already recorded on a closed row is delivered again after cold start
- **THEN** no new instance or log is created

#### Scenario: Lost append response

- **WHEN** append returns an error after the row became visible
- **THEN** the writer rereads by stable ID and recognizes the unique consistent persisted row without appending again

#### Scenario: Unresolved append

- **WHEN** an append outcome cannot be established by rereading
- **THEN** the writer propagates an error without an immediate blind append or a success confirmation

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

### Requirement: Verifiable activation and storage limits

The project SHALL provide an offline immutable-snapshot report of duplicate request IDs, action IDs and open keys. Activation SHALL require a collision-free report, action_ids header, drained previous writers and no concurrent manual editing. Documentation SHALL explain throttling, reduced throughput and the residual ambiguous-write/delayed-visibility limitation of Sheets. Sheets outages SHALL cause storage errors rather than claim an independently available repository.

#### Scenario: Existing duplicates

- **WHEN** a snapshot contains duplicate open keys
- **THEN** the report identifies the rows without merging or deleting them

#### Scenario: Sheet unavailable

- **WHEN** storage cannot be read or a write cannot be established
- **THEN** no mutation success is confirmed and the caller receives a recoverable error
