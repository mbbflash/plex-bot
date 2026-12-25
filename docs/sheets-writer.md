# Operational Sheets writer

Google Sheets is the source of truth until the bot moves to DynamoDB; the
single-writer rules below apply to both (see `dynamodb-storage.md`). `reservedConcurrency: 1` on
the single bot Lambda and process-wide serialization prevent overlapping bot
updates. A separate shared queue protects each store read-modify-write operation.
This is a supported single-writer topology, not a Sheets transaction or a
distributed lock. Independent bot functions, active older versions, local polling
against the production Sheet and concurrent manual edits are unsupported.

## Prepare before a production release

1. Stop mutations and drain previous invocations; stop any polling process.
2. Retain the existing request columns and add the `action_ids` header. Existing
   blank cells are valid. Keep the `request_id` preparation described in
   `request-id-sheet-migration.md`.
3. Export a fresh immutable snapshot as a JSON array of rows, then run
   `npx tsx scripts/check-request-consistency.ts snapshot.json`. It only reports
   row numbers, never writes the Sheet. Resolve reported duplicate IDs, actions,
   malformed rows and open keys explicitly before activation; do not merge or
   delete history automatically.
4. Release through the approved develop → main PR flow. Confirm the deployed
   function has reserved concurrency 1 before reopening mutations. No second
   writer may be active. Make manual edits only during maintenance.
5. Verify two close confirmations and two different-user joins, join versus close,
   duplicate callback delivery and historical redelivery after closure. Confirm
   one open instance and persisted distinct user counts.

## Limits and failures

Excess synchronous Lambda invocations are throttled, not queued by the concurrency
setting. Telegram must redeliver failed webhook calls. Monitor webhook errors,
Lambda throttles and latency; throughput is intentionally limited. Scheduled log
recovery must use the same bot function and serialization boundary.

`action_ids` stores the last 200 callback IDs of a request, without expiry, on the same row
write as state or membership; older ones leave first, so nobody can fill the cell. Mutable history/users cells are limited to 40000 characters. Limits
or corrupt history cause an error, never silent truncation. Membership is an
exact ID set. A closed instance cannot gain users or change terminal state.

After an append error the store rereads the stable instance ID and accepts only a
unique consistent row. It does not immediately append again. An unresolved write
raises an error; no creation success is sent. Sheets can delay visibility after a
timeout, so a later retry still has a residual ambiguity risk. Inspect and
reconcile the Sheet after persistent ambiguous errors. No exactly-once guarantee
is claimed. Outages affect both reads and writes; there is no secondary database.

State may persist before a Telegram call fails. Repeated callbacks do not repeat
the mutation; recoverable admin-log delivery is handled separately. Personal
notifications are not covered by an outbox and may require operational recovery.
Rollback keeps durable IDs/action history and follows the normal PR release flow.

References: [Serverless function concurrency](https://www.serverless.com/framework/docs/providers/aws/guide/functions)
and [AWS concurrency behavior](https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html).
