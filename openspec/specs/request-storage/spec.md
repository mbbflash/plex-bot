# request-storage Specification

## Purpose

Store the operational data of the bot in the SQLite database of its Cloudflare Durable Object, inside the Workers Free quotas, and keep a readable report in Google Sheets.

## Requirements

### Requirement: One database

The SQLite database of the single Durable Object SHALL be the only source of truth and SHALL stay in the European Union. Local development SHALL use a separate SQLite file. Google Sheets SHALL NOT be read by the running bot as a source of data.

#### Scenario: Report not configured

- **WHEN** no spreadsheet is configured
- **THEN** the bot works normally and writes no report

#### Scenario: Daily quota exhausted

- **WHEN** Cloudflare refuses executions because the free quota is over
- **THEN** the bot is stopped without charges, the data stays intact and Telegram delivers the pending updates again later

### Requirement: Safe writes

A row SHALL have a unique identity, and an insert SHALL fail if its identity exists. A failed write SHALL NOT leave unsaved values visible to later reads.

#### Scenario: Failed write

- **WHEN** saving a row fails
- **THEN** the caller receives the error and the next read returns the previous values

### Requirement: Report in Google Sheets

After an update that changes requests, users or problems, and every thirty minutes, the bot SHALL compare the report with the database and rewrite as plain text the worksheets that differ. The report SHALL NOT contain Telegram IDs nor what each person watches. Manual edits SHALL be overwritten and worksheets with other columns SHALL NOT be changed. A failure SHALL NOT affect the reply to the user.

#### Scenario: Google is unavailable

- **WHEN** writing the report fails
- **THEN** the data stays in the database, a later pass writes the report, and the admin channel is told when it has been stuck for two hours

### Requirement: Controlled import

An import SHALL read a backup file or the spreadsheet of an earlier version without modifying it, write everything or nothing, and compare every cell afterwards. It SHALL refuse a database that already has requests unless replacement is explicit.

#### Scenario: Invalid source row

- **WHEN** a row has no stable identity that can be calculated, or the identity is duplicated
- **THEN** the import fails and the database is unchanged
