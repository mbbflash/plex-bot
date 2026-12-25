# request-storage Specification

## Purpose

Store the operational data of the bot in the SQLite database of its Cloudflare Durable Object, inside the Workers Free quotas, and keep a readable live copy in Google Sheets.

## Requirements

### Requirement: One database

The SQLite database of the single Durable Object SHALL be the only source of truth and SHALL stay in the European Union. Local development SHALL use a separate SQLite file. Google Sheets SHALL NOT be read by the running bot as a source of data.

#### Scenario: Copy not configured

- **WHEN** no spreadsheet is configured
- **THEN** the bot works normally and copies nothing

#### Scenario: Daily quota exhausted

- **WHEN** Cloudflare refuses executions because the free quota is over
- **THEN** the bot is stopped without charges, the data stays intact and Telegram delivers the pending updates again later

### Requirement: Safe writes

A row SHALL have a unique identity, and an insert SHALL fail if its identity exists. A failed write SHALL NOT leave unsaved values visible to later reads.

#### Scenario: Failed write

- **WHEN** saving a row fails
- **THEN** the caller receives the error and the next read returns the previous values

### Requirement: Live copy in Google Sheets

After an update the bot SHALL copy the changed tables to the configured spreadsheet as plain text, and every thirty minutes it SHALL compare all of them. Manual edits SHALL be overwritten. A copy failure SHALL NOT affect the reply to the user.

#### Scenario: Google is unavailable

- **WHEN** a copy fails
- **THEN** the data stays in the database, a later pass completes the copy, and the admin channel is told when the copy has been stuck for two hours

### Requirement: Controlled import

An import SHALL read a backup file or the spreadsheet of an earlier version without modifying it, write everything or nothing, and compare every cell afterwards. It SHALL refuse a database that already has requests unless replacement is explicit.

#### Scenario: Invalid source row

- **WHEN** a row has no stable identity that can be calculated, or the identity is duplicated
- **THEN** the import fails and the database is unchanged
