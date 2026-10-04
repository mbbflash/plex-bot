## Context

Recovery shares the bot Lambda with webhook handling, reserved concurrency one and a twelve-second timeout. Each scheduled execution processes one due Sheet row. The user selected a thirty-minute interval.

## Goals / Non-Goals

Goals: reduce scheduled invocations thirtyfold while preserving durable single-writer recovery and immediate interactive delivery.

Non-goals: increase batch size, migrate storage or change retry eligibility and attempt limits.

## Decisions

Use `rate(30 minutes)` on the existing rule. Require the same expression in protected production verification. Keep 1/2/4/8-minute retry eligibility timestamps: these are minimum waits, and background attempts occur on a later scheduled tick. Submission/join and explicit resend still attempt delivery immediately.

## Risks / Trade-offs

- Background throughput is at most two rows per hour; pending work can wait longer behind other rows. Document the accepted behavior instead of increasing the batch beyond the function timeout.
- Scheduled retry latency is normally at least one thirty-minute tick despite shorter eligibility timestamps. Preserve bounded attempts and explicit recovery.

## Migration Plan

No Sheet migration. Validate, integrate through a develop PR, release develop into main and verify the actual rule and target. Rollback uses a revert through the same release process.
