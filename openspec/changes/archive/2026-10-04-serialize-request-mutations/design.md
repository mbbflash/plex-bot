## Context

Sheets remains operational. It has no compare-and-swap or multi-row transaction. Instance IDs and current-log checks are integrated, but create/join overlap and users are appended blindly.

## Goals / Non-Goals

**Goals:** one application writer, preserve joins, durable action recognition after cold starts, honest errors.
**Non-Goals:** distributed transactions with Telegram, independent writers, simultaneous manual editing, DynamoDB or the log outbox handled next.

## Decisions

1. reservedConcurrency: 1 limits simultaneous invocations of the bot function. A process-wide queue serializes whole bot updates in all modes; a separate shared store queue protects read-modify-write calls outside middleware. Never nest the same queue. Supported topology requires one active bot function and no polling process on its Sheet. Sources: https://www.serverless.com/framework/docs/providers/aws/guide/functions and https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html.
2. action_ids is a JSON cell of callback IDs retained without expiry. Create persists action with record; join persists users and action in one row.save; admin persists status and action together. Lookup includes closed history, so redelivery cannot reopen a request. New clicks remain distinct. Legacy blank means empty list; malformed JSON fails closed. Limit each mutable cell to 40000 characters without truncation.
3. saveRequest checks instance/action and open-key collisions before append. On append error reread request_id and accept only a unique consistent record; never immediately append again. If unresolved propagate failure. Subsequent retries reread before writing. Delayed visibility after an ambiguous timeout remains a Sheets limitation requiring reconciliation; this is not exactly-once storage.
4. addUser rereads exact identity/status, unions users and records the action even for an already subscribed user, then returns the persisted record. Messages count that record. Closed requests cannot gain users or change terminal state; metadata/log references remain updateable by exact ID.
5. Submission looks up callback action before Plex/create. Already persisted actions report prior registration without duplicate log or notifications. Log-delivery repair is the next change. Satisfied movies persist the action with their historical row while retaining best-effort logging. No success is sent for a failed request write.
6. Offline snapshot report detects duplicate instance IDs, actions and open functional keys without editing data. Future activation drains old writers, adds action_ids header, validates the snapshot and starts exactly one writer. No data migration or deploy occurs now.

## Risks / Trade-offs

- Reserved concurrency throttles excess synchronous calls rather than queueing them; Telegram redelivery and latency must be verified on release.
- Manual edits or independent functions bypass serialization: only edit in maintenance with the bot stopped.
- Sheets timeout is not rollback: use stable IDs/rereads and explicit ambiguous-write errors; delayed visibility requires reconciliation.
- Telegram can fail after state persistence: mutations remain idempotent, log repair follows; personal notifications are not an outbox.

## Migration Plan

Integrate develop with local and CI checks. Before a future release prepare headers, collision report and drain previous writers. Rollback through develop to main retains action_ids; never delete durable action history.

## Open Questions

None. Sheets with one writer and documented limits is the chosen architecture.
