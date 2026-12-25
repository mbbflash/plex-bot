# Admin log recovery

Delivery state lives in the columns `delivery_status`, `delivery_attempts`,
`delivery_next_retry_at`, `log_kind`, `log_coverage` and `log_observed_at` of the request, next
to `request_id`, `action_ids` and the canonical `chat_id`/`msg_id`.

A request is registered with pending delivery and its original seasonal log
snapshot in one row write. The service saves attempt bookkeeping first, sends
text without buttons, associates the message, activates the admin keyboard and
marks delivery complete. Only then does the bot say forwarding succeeded.
History distinguishes forwarding pending/failed from the request's functional
status. Joins preserve semantic context and dirty delivery in the membership write.

A Cloudflare cron trigger runs every 30 minutes and uses the same Durable Object and
serialization queue. Each run processes at most one due row: background throughput
is at most two rows per hour. Automatic attempts use 1/2/4/8-minute minimum waits;
eligible retries run on a later scheduled tick, not at the exact retry timestamp.
Attempts stop after five and retain failed state. A terminated
fifth attempt is marked failed on the next run. Explicit confirmation or `/resend`
can open a fresh limited cycle; duplicate callback delivery does not reset it.
Submission/join delivery and explicit resend still run immediately. Pending work
can wait longer behind other rows, so monitor backlog when using this cadence.

Administrators can temporarily enable approximately thirty-second recovery and
restore the normal cadence using the commands in `admin-recovery-control.md`.
Fast ticks use the same serialized writer and persisted duplicate protection;
the ordinary schedule avoids extra request processing while fast mode is active.

Known references are repaired rather than resent. Deleted known messages are
cleared for recreation on a later attempt. `/resend` explicitly replaces a log,
preserving the previous reference until the new one is saved, then best-effort
clears its buttons. If association fails, the new message has no buttons. Unknown
Telegram send outcomes can leave physical inert copies; current-reference checks
ensure only the canonical panel can act. No physical exactly-once claim is made.

Legacy open rows are repaired before being classified delivered. Existing
references are edited/verified, missing ones are sent and IDs are assigned through
the exact legacy selector first. Missing seasonal snapshots are labeled legacy
and unavailable rather than inferred from current Plex data. Closed history and
satisfied-movie best-effort records are excluded from open-log recovery.

The logs of the Worker receive one line for each Delivered/Pending/Failed/RecoveryError
outcome, without titles, names or IDs. Exhausted deliveries, Telegram problems and a stuck copy
are reported in the admin channel; see "Alerts and backups" in
[the Cloudflare guide](cloudflare-staging.md).

A delivery error after registration gives pending feedback, never false forwarding success.
The one-row limit for each run bounds throughput; monitor the backlog. Before a rollback keep
all delivery and action columns, which later repairs need.

# Notifiche dopo le transizioni amministrative

La colonna esistente `episode_events` contiene anche le notifiche delle richieste
senza obiettivi episodici. Stato, azione idempotente ed eventi dei destinatari vengono
salvati insieme prima di contattare Telegram. Gli eventi legacy conservano
`parseMode: MarkdownV2` e i testi precedenti; quelli TV restano compatibili.

Il recupero normale e rapido elabora al massimo una richiesta legacy con effetti
pendenti per giro, anche se già chiusa. Un fallimento del pannello non elimina le
notifiche e ogni destinatario ha un massimo di cinque tentativi. I 403 diventano
fallimenti ispezionabili; gli altri destinatari continuano. Gli invii dall'esito
ambiguo possono essere ripetuti, senza garanzia exactly once.

Non vengono generati eventi retroattivi per transizioni
avvenute prima di questa correzione.
