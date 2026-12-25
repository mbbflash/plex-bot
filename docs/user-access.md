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

The `bot_users` worksheet holds one row per Telegram ID with plain columns:
`user_id`, `username`, `name`, `status`, `requested_at`, `decided_at`,
`decided_by`, `card_message_id`. `status` is `pending`, `approved`, `denied` or
`revoked`; any other value is treated as `denied`. Names come from strangers and
are written raw, so Sheets never evaluates them as formulas.

Handlers only know the `UserAccessStore` interface in
`src/domain/user-access.ts`. Moving to another database means writing another
implementation and copying the rows.

Reads are cached for up to 30 seconds in each process, so a manual edit of the
worksheet takes effect within that time.

## Release

The existing `prepare` step creates the worksheet and approves every numeric
Telegram ID found in requests, followed seasons and issues. It logs only counts:
`approvedFromHistory` and `skipped` (references that are not a Telegram ID; those
people simply ask for access like anyone else). It adds missing rows only, so an
excluded person stays excluded. Do not delete a row to exclude someone: at the
next release a person with old requests would be approved again. Use the panel or
set `status` to `revoked`.

Rolling back to an earlier version reopens the bot to everyone; the worksheet
can stay in place.

## Panel

An administrator of the log channel sends `/utenti` to the bot in private. In
the channel the command only publishes a link, so subscribers do not see IDs.
Adding people uses Telegram's own user picker, which returns the ID even for
someone who never started the bot. Telegram does not let a bot write first, so in
that case the administrator forwards the bot link.
