## Context

The serialized bot owns both Sheet delivery state and recovery controls. Each fast tick processes one due row; a due-only query cannot distinguish an empty backlog from a retry waiting for its timestamp.

## Goals / Non-Goals

**Goals:** Restore normal cadence automatically when no automatically retryable open row remains, while preserving pending future retries and manual controls.

**Non-Goals:** Change retry limits, repair exhausted requests automatically, remove normal recovery, introduce DynamoDB or new infrastructure.

## Decisions

- Query retryable backlog after successful fast recovery, including future-due rows. Closed, delivered and failed rows are excluded. Checking only the due query would stop too early.
- Add an optional store capability for compatibility with existing adapters; an unavailable capability conservatively keeps fast mode active.
- Reuse stop: persist normal mode before disabling the clock. Serialized updates prevent new requests racing this decision; later requests use immediate delivery and ordinary recovery.
- Do not send an automatic channel message. Status reflects the stored mode and command responses explain automatic completion.

## Risks / Trade-offs

- Extra Sheet read per accepted fast tick → limited to fast mode; stopping avoids subsequent fast polling.
- Read failure → retain fast mode and surface existing recovery errors.
- AWS disable failure → persisted normal mode makes late ticks inert; normal schedule reconciles the rule.
- Exhausted deliveries remain unresolved → explicit resend can restart the bounded delivery cycle; document this limit.

## Migration Plan

Release through feature PR to develop and release PR to main; no new storage or AWS resources. Verify mode/rules using the protected workflow. Rollback through a revert in develop and release PR.

## Open Questions

None.
