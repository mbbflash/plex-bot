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

### Requirement: Unreadable rows

A row of problems, follows or open choices that cannot be read SHALL be skipped, kept in the database and reported in the logs without its content. It SHALL NOT stop the work on the other rows.

#### Scenario: One damaged row

- **WHEN** one followed series cannot be read
- **THEN** the notices of the other followed series are still delivered

### Requirement: Closed notices

A delivered or failed notice SHALL be deleted within a few rounds after 90 days from its last attempt.

#### Scenario: Old notice

- **WHEN** a notice was delivered more than 90 days ago
- **THEN** the periodic round removes it, a few at a time

### Requirement: Report in Google Sheets

The report SHALL have four worksheets, Richieste, Utenti, Problemi and Statistiche, written as plain text. It SHALL be compared with the database shortly after a change to requests, users or problems and every thirty minutes, and only the worksheets that differ SHALL be rewritten. It SHALL NOT contain Telegram IDs nor what each person watches. A failure SHALL NOT affect the reply to the user.

#### Scenario: New request

- **WHEN** a person asks for a title
- **THEN** the report shows the request with the names of who asked, newest first

#### Scenario: Manual edit

- **WHEN** somebody edits a cell of the report
- **THEN** a later pass restores the value of the database

#### Scenario: Worksheet with other columns

- **WHEN** a worksheet has the same name but different columns
- **THEN** the bot does not clear it and reports the failure

#### Scenario: Viewing totals

- **WHEN** a viewing summary exists
- **THEN** Statistiche shows totals and titles, without the people who watched them

#### Scenario: Google is unavailable

- **WHEN** writing the report fails
- **THEN** the data stays in the database, a later pass writes the report, and the admin channel is told when it has been stuck for two hours

### Requirement: Controlled import

An import SHALL read a backup file or the spreadsheet of an earlier version without modifying it, write everything or nothing, and compare every cell afterwards. It SHALL refuse a database that already has requests unless replacement is explicit.

#### Scenario: Invalid source row

- **WHEN** a row has no stable identity that can be calculated, or the identity is duplicated
- **THEN** the import fails and the database is unchanged
