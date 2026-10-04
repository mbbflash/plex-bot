# production-readiness Specification

## Purpose

Define production preparation that preserves historical Google Sheets requests and verifies deployed resources through protected credentials with sanitized operational evidence.

## Requirements

### Requirement: Production preparation preserves historical requests

The operations workflow SHALL drain the single Lambda writer, preserve a backup and validate historical data before adding required headers and deterministic request IDs. It SHALL preserve all existing request cells and restore reserved concurrency one after preparation or failure.

#### Scenario: Valid legacy worksheet

- **WHEN** authorized preparation runs against a consistent worksheet
- **THEN** missing headers and context storage are added, only absent IDs are assigned, and the original worksheet remains available as a backup

#### Scenario: Conflicting history or concurrent changes

- **WHEN** collisions, malformed rows or a snapshot mismatch are detected
- **THEN** preparation fails without deleting or merging requests and restores Lambda invocation capacity

### Requirement: Release verification uses protected credentials

Production operations SHALL use the existing GitHub production environment and OIDC role without exposing credentials. Verification SHALL inspect the deployed function, stack, schedule, alarms, Sheets, webhook, menu, build metadata and API response without sending user messages or creating test requests.

#### Scenario: Healthy release

- **WHEN** verification runs after the main deployment
- **THEN** it reports sanitized evidence and fails if a required deployed resource or operational prerequisite is absent
