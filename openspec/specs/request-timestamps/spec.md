# request-timestamps Specification

## Purpose

Definire la rappresentazione canonica, la lettura e la migrazione dei timestamp delle richieste Plex.

## Requirements

### Requirement: Canonical request timestamp storage

The bot SHALL store timestamps for newly created requests as valid UTC ISO-8601 strings representing the Telegram message instant.

#### Scenario: New request is persisted

- **WHEN** a user confirms a new request whose Telegram message contains a Unix timestamp
- **THEN** the saved request timestamp is the equivalent UTC ISO-8601 value ending in `Z`

### Requirement: ISO timestamp consumption

The bot SHALL parse stored request timestamps as ISO-8601 for relative-age messages and chronological sorting.

#### Scenario: Requests are sorted by timestamp

- **WHEN** multiple requests in the same open or closed group have valid ISO-8601 timestamps
- **THEN** they are listed from newest to oldest

#### Scenario: Stored timestamp is invalid

- **WHEN** a stored timestamp is not valid ISO-8601
- **THEN** the bot displays `data non disponibile` instead of `Invalid date` and places the row after valid rows in the same status group

### Requirement: Existing timestamp migration

All existing localized timestamp cells MUST be converted from `Europe/Rome` wall-clock time to UTC ISO-8601 before the ISO-only bot version is deployed.

#### Scenario: Summer timestamp is migrated

- **WHEN** `17 luglio 2026 @ 22:18` is converted during the bulk rewrite
- **THEN** its canonical stored value is `2026-07-17T20:18:00.000Z`

#### Scenario: Winter timestamp is migrated

- **WHEN** `28 gennaio 2024 @ 09:55` is converted during the bulk rewrite
- **THEN** its canonical stored value is `2024-01-28T08:55:00.000Z`
