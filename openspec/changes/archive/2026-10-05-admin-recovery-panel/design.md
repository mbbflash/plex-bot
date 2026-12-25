## Context

The admin channel is the configured Telegram channel and the human administrator cannot post there. The existing serialized Lambda already handles inline request actions and durable recovery mode. Commands remain a secondary path for administrators with posting access.

## Goals / Non-Goals

**Goals:** One accessible recovery card, durable canonical identity, current mode/buttons, current administrator authorization and automatic publication on release.

**Non-Goals:** Change request-card actions, add controls to every request, move storage from Sheets, auto-pin the card or change recovery cadence/limits.

## Decisions

- Store the singleton card reference in `bot_panels`, prepared idempotently without changing request history or recovery mode. Separate storage avoids overloading existing control columns.
- Resolve configured channel names or padded numeric values to Telegram's canonical numeric chat ID before sending, storing or authorizing callbacks; persist the actual send response identity. The initial protected publication exposed INVALID_REFERENCE at persistence, so raw configuration is not a durable chat identity.
- Publish text without buttons, persist its chat/message identity, then activate its keyboard. Retried association failures may leave inert physical copies; only the saved canonical card can act.
- Update the same saved message after start/stop (including automatic stop), refresh and normal scheduled reconciliation. Deleted messages are recreated; permission/network failures never trigger blind resend. A not-modified edit is success.
- Route a reserved callback prefix before ordinary request actions. Check configured chat, exact saved message and current actor membership via getChatMember; unavailable authorization fails closed. Unauthorized callbacks cannot read recovery mode or change controls.
- Acknowledge authorized callbacks before work. If mode/scheduler synchronization fails, render a warning on the card when storage/Telegram are available, retain durable state and emit sanitized recovery metrics.
- During protected post-deploy synchronization, drain the Lambda writer before publishing/updating the card, then restore concurrency one. This uses existing AWS permissions; no separate operational writer overlaps the bot.
- Protected verification drains the writer, edits only the registered card to its expected text/buttons, tolerates not-modified and never creates another post, then restores concurrency one. The card can be pinned manually.

## Risks / Trade-offs

- Unknown send outcome or association failure → possible inert duplicates, with no active keyboard before durable association; normal reconciliation retries known references.
- Rendering failure after successful mode change → mode remains durable; Refresh and normal schedule repair display. The display describes persisted mode rather than proving AWS rule health.
- Deleted card → normal reconciliation recreates it; old callbacks are rejected by canonical identity.
- Initial Telegram permissions missing → protected deployment synchronization fails visibly and restores the writer; no false ready claim.
- Scheduled checks add one bounded panel edit → avoid edits on every fast tick; update on transitions and normal schedule only.

## Migration Plan

Prepare bot_panels while writer is drained, deploy 2.4 through develop-to-main release, publish/synchronize the card while drained, and verify saved identity/text/buttons. Retain panel state on rollback and land reverts through develop. No manual Sheet preparation.

## Open Questions

None.
