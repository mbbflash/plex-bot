## Context

Sheets is the operational store. The existing bot Lambda is serialized with reserved concurrency one and a twelve-second timeout. EventBridge scheduled rules have one-minute minimum precision; sleeping inside that writer would block Telegram updates. The approved normal cadence is thirty minutes.

## Goals / Non-Goals

Goals: authorized durable fast-mode controls, approximately thirty-second recovery opportunities, immediate stop semantics and inactive fast scheduling in normal mode.

Non-goals: hard real-time timing, a second Sheet writer, unbounded recovery batches, database migration or unrelated user commands.

## Decisions

- `/verifica_avvia`, `/verifica_ferma`, `/verifica_stato` require the configured admin chat and administrator/creator membership. Channel posts are accepted only from that configured channel; anonymous group posts require its sender-chat identity. Other chats cannot change mode. Support bot suffixes and reject commands for another bot.
- A dedicated `bot_control` tab stores one recovery row with mode, start timestamp and last claimed tick time. Preparation creates the tab through CI. Missing, duplicate or malformed state fails closed. The bot is the only runtime writer.
- An initially disabled, named EventBridge rule invokes a clock Lambda every minute. The clock carries no Telegram/Google/Plex credentials, asynchronously invokes the bot immediately and thirty seconds later, and does no request processing. Its wait has its own seventy-five-second envelope; the bot retains twelve seconds and concurrency one. The clock itself needs no reserved concurrency: overlapping clock invocations cannot bypass the writer's durable tick guard.
- The bot claims numbered thirty-second windows durably before recovery. Each clock run emits the current and next window number. Duplicate, stale pre-start, expired, future and stopped ticks do nothing. One due request is processed per accepted window; delivery jitter does not create hard timing guarantees. The normal schedule skips delivery while fast mode is active and reconciles the clock rule to persisted mode.
- Start saves mode before enabling the rule and requesting an initial clock invocation. Stop saves normal mode before disabling the rule, so in-flight clock ticks become inert even if AWS disable fails. Repeated commands are safe; partial AWS failure is reported without false success and can be repaired by repetition or normal scheduled reconciliation.
- Runtime IAM permits only rule updates for this named rule and invocation of the two bot/clock functions. Move provider application secrets into the bot function environment so the clock never receives them. Deployment restores rule state from Sheets after provisioning.
- Public commands stay unchanged. Register control commands in the admin chat's scoped menu where Telegram supports a menu; preserve channel-post command support independently of menu availability.

## Risks / Trade-offs

- AWS scheduling/asynchronous delivery/throttling adds jitter; report approximately thirty seconds, never promise hard deadlines. Persisted tick claims prevent duplicate rapid work.
- A crash after claim can skip one opportunity; delivery bookkeeping and subsequent ticks recover outstanding work with existing bounded attempts.
- The shared single writer can throttle clock-triggered work during user updates; preserve serialization and prioritize no concurrent Sheet mutations over exact cadence.
- CloudFormation may require existing deployment-role infrastructure permissions. If the protected workflow denies provisioning, document the exact missing permission instead of bypassing gates or deploying locally.

## Migration Plan

Create the control tab while draining the writer, default to normal, integrate a feature PR with version 2.2, release through develop to main, synchronize rule state and scoped commands, and verify rule targets/mode plus existing production health. Retain the tab on rollback; disable the clock through the normal control before reverting through the release process.

## Open Questions

None: controls apply to the configured Telegram admin chat and mode remains fast until explicitly stopped.
