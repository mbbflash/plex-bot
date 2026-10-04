## Why

Concurrent confirmations can duplicate Sheets rows or lose users. Sheets remains authoritative by explicit project decision; use one application writer and durable action IDs without claiming database transactions.

## What Changes

- Serialize complete bot updates and store read-modify-write operations; reserve one concurrent invocation for the bot Lambda.
- Persist callback action IDs with the mutation, deduplicate users as a set and display persisted counts.
- Reject ambiguous identities, closed-row joins and blind retries after ambiguous appends.
- Provide an offline collision report and activation instructions excluding independent writers and concurrent manual edits.

## Capabilities

### New Capabilities

- `request-consistency`: single Sheets writer, durable idempotence and explicit limits.

### Modified Capabilities

- `request-lifecycle`: exact-instance mutations in the serialized writer.
- `season-requests`: independent season keys in operational Sheets.
- `my-requests`: membership and counts from persisted Sheets data.

## Impact

Depends on the integrated request instance IDs. Changes bot middleware, Sheets adapter, submission/admin, concurrency configuration and docs. No DynamoDB, projection or production data migration. Recoverable Telegram log delivery remains the next change. Integration targets develop only.
