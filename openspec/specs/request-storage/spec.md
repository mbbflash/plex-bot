# request-storage Specification

## Purpose

Store the operational data of the bot in DynamoDB inside its always-free quota, keep a readable live copy in Google Sheets, and allow a controlled switch in both directions.

## Requirements

### Requirement: One active database

`DYNAMODB_TABLE` SHALL select DynamoDB; without it Google Sheets SHALL remain the database. A release SHALL NOT change the active database. Every business rule SHALL be the same with both.

#### Scenario: Release with a different setting

- **WHEN** the release variable and the deployed value disagree
- **THEN** preparation stops before the deployment

### Requirement: No silent overwrite

Every write SHALL be conditional on the revision that was read, and an insert SHALL fail if its identity exists. A write whose response was lost SHALL be recognized as successful.

#### Scenario: Concurrent change

- **WHEN** a row changed after it was read
- **THEN** the second write fails and the first is preserved

### Requirement: Live copy in Google Sheets

After every update the bot SHALL copy the changed tables to Google Sheets as plain text, and every thirty minutes it SHALL compare all of them. Manual edits SHALL be overwritten. A copy failure SHALL NOT affect the reply to the user.

#### Scenario: Google is unavailable

- **WHEN** a copy fails
- **THEN** the data stays in DynamoDB, a metric is emitted, and a later pass completes the copy

### Requirement: Controlled migration

Migration SHALL run with the writer stopped, copy every table in order, compare each copy with its source, and only then switch the deployed function. It SHALL be repeatable after a failure. Returning to Google Sheets SHALL require a complete copy first.

#### Scenario: Invalid source row

- **WHEN** a row has no stable identity, or the identity is duplicated
- **THEN** migration fails and Google Sheets remains the active database
