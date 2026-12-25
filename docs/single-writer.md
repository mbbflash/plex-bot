# Single writer

The SQLite database of the Cloudflare Durable Object is the only source of truth. Cloudflare runs
one instance of the object in the world, so a second writer cannot exist. Inside it bot updates
are processed one at a time, and a second queue protects each read-modify-write operation of the
request store. Local polling has its own database file and never touches the hosted one.

Google Sheets receives a copy after the changes. Manual edits there are overwritten and never
reach the bot; to change data use the bot or `database:cloudflare`.

## Repeated deliveries

Telegram sends an update again until it receives an answer, for example after the Cloudflare
daily quota has stopped the bot. Repeating it must not repeat its effects:

- `action_ids` stores the last 200 callback IDs of a request, without expiry, in the same row
  write as state or membership. An ID already stored creates no request, adds no person and
  repeats no transition, even after a restart or after the request is closed;
- choices saved as contexts carry their own identity, so a second tap on the same button is
  recognized too;
- a request that is still open is joined, never created again.

`tests/redelivery.test.ts` proves it on the real database, with the same instance and with a
restarted one. A search repeated by Telegram can only show the same card twice.

## Limits and failures

Mutable history and users cells are limited to 40,000 characters, less than what a
Google Sheets cell accepts, so that the copy is always complete. Limits or corrupt history cause
an error, never silent truncation. Older callback IDs leave first, so nobody can fill the cell.
Membership is an exact ID set. A closed instance cannot gain users or change terminal state.

State may be saved before a Telegram call fails. Repeated callbacks do not repeat the mutation;
the admin log and personal notifications have their own bounded retries, see
[the recovery guide](request-log-recovery.md).
