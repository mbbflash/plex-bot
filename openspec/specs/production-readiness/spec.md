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

A deployment SHALL verify the signed-in Cloudflare account, the bot, its admin channel and the configured external services before changing anything, and SHALL stop if Telegram points to another server. It SHALL NOT print credentials, message users or create requests.

#### Scenario: Another server owns the webhook

- **WHEN** the Telegram bot already has a webhook on a different address
- **THEN** the deployment stops unless the takeover is explicit
