# production-readiness Specification

## Purpose

Define how historical requests enter the bot database and how a deployment is checked without exposing credentials.

## Requirements

### Requirement: Import preserves historical requests

The import SHALL validate the historical data before writing, calculate deterministic request IDs only where they are absent, preserve every existing cell and leave the source spreadsheet untouched.

#### Scenario: Valid legacy spreadsheet

- **WHEN** an authorized import reads the consistent spreadsheet of an earlier version
- **THEN** missing tables stay empty, only absent IDs are assigned and existing requesters are approved

#### Scenario: Conflicting history

- **WHEN** collisions or malformed rows are detected
- **THEN** the import fails without deleting or merging requests

### Requirement: Checked deployment

A deployment SHALL verify the bot, its admin channel and the configured external services before changing anything, and SHALL NOT move a Telegram webhook that belongs to another server. With an interactive sign-in it SHALL also verify the signed-in Cloudflare account; with an API token it SHALL act only on the declared account. It SHALL NOT print credentials, message users or create requests.

#### Scenario: Another server owns the webhook

- **WHEN** the Telegram bot already has a webhook on a different address
- **THEN** a staging deployment stops unless the takeover is explicit, and a production deployment publishes the bot asleep

#### Scenario: Token limited to one Worker

- **WHEN** a deployment uses an API token that can edit only its Worker
- **THEN** it completes without reading data of the whole account

### Requirement: Explicit production switch

Moving Telegram to the production bot SHALL be a separate command that changes nothing without explicit confirmation. Until then the published bot SHALL refuse updates, send no message and run no background job. Before moving, the command SHALL verify that the data is in the European Union and equal to the source spreadsheet, unless the comparison is explicitly skipped.

#### Scenario: Data changed after the import

- **WHEN** the source spreadsheet differs from the database
- **THEN** the switch stops and the webhook stays where it is

#### Scenario: Interrupted switch

- **WHEN** the command stops after moving the webhook and before waking the bot
- **THEN** updates are refused so that Telegram keeps them, and repeating the command completes the switch
