# request-timestamps Specification

## Purpose

Definire la rappresentazione canonica e la lettura dei timestamp delle richieste Plex.

## Requirements

### Requirement: Canonical request timestamp storage

The bot SHALL store timestamps for newly created requests as valid UTC ISO-8601 strings representing the Telegram message instant.

#### Scenario: New request is persisted

- **WHEN** a user confirms a new request whose Telegram message contains a Unix timestamp
- **THEN** the saved request timestamp is the equivalent UTC ISO-8601 value ending in `Z`

### Requirement: ISO timestamp consumption

The bot SHALL read stored request timestamps as ISO-8601 for ages and for sorting from newest to oldest.

#### Scenario: Requests are sorted by timestamp

- **WHEN** a group contains several requests
- **THEN** they are listed from newest to oldest

#### Scenario: Stored timestamp is invalid

- **WHEN** a stored timestamp is not valid ISO-8601
- **THEN** the open list shows the request without an age instead of an invalid date
