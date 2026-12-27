# User access

Only approved people can use the bot. The check is a single gate in
`src/bot/access-gate.ts`, in front of every message and button; new features are
covered without extra work. Admin buttons in the log channel verify the
administrator on their own.

Administrators of the log channel are approved on first contact. While they use the bot
their role is checked again about every hour; without it they go back to `pending`, and a
new card asks for a decision. Someone denied or excluded gets no more notices, and their
follows are turned off.

## Storage

The `bot_users` table holds one row per Telegram ID with plain columns:
`user_id`, `username`, `name`, `status`, `requested_at`, `decided_at`,
`decided_by`, `card_message_id`. `status` is `pending`, `approved`, `denied` or
`revoked`; any other value is treated as `denied`. Names come from strangers and
are written raw in the report, so Google Sheets never evaluates them as formulas.

Handlers only know the `UserAccessStore` interface in
`src/domain/user-access.ts`. Moving to another database means writing another
implementation and copying the rows.

Decisions are taken only from the bot. The Google Sheets report is never read back, so editing it
changes nothing.

## Importing data

Importing data without a list of people approves every numeric Telegram ID found in requests,
followed seasons and issues; anyone else simply asks for access. People already denied or
excluded in the database stay so.

## Panel

An administrator of the log channel sends `/utenti` to the bot in private. In
the channel the command only publishes a link, so subscribers do not see IDs.
Adding people uses Telegram's own user picker, which returns the ID even for
someone who never started the bot. Telegram does not let a bot write first, so in
that case the administrator forwards the bot link.
