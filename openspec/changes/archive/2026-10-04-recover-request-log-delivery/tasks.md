## 1. Sheets plan and durable model

- [x] 1.1 Reconcile artifacts with integrated single-writer Sheets and stable identity.
- [x] 1.2 Persist delivery bookkeeping and reproducible log context with creation; define safe legacy reads.

## 2. Shared protocol and feedback

- [x] 2.1 Implement send without buttons, canonical association, activation and delivered marking; repair known references and bounded retries.
- [x] 2.2 Integrate create/join/already-joined/duplicate recovery and pending feedback/history labels.
- [x] 2.3 Route resend through the same renderer/protocol, preserving prior reference until association.
- [x] 2.4 Exclude closed/satisfied requests and retain seasonal snapshots with honest legacy fallback.

## 3. Recovery and operations

- [x] 3.1 Add minute schedule on the same serialized bot function, due-row selection, backoff and five-attempt ceiling.
- [x] 3.2 Add sanitized metrics, independent CloudWatch alarm and offline configuration tests.
- [x] 3.3 Document headers, legacy repair, rollout/manual recovery and rollback.

## 4. Verification

- [x] 4.1 Test failures across save/send/association/activation, unknown outcomes, retries after cold start and no false confirmations.
- [x] 4.2 Test due scheduling, exhaustion/reset, closure, reference replacement and snapshot preservation.
- [x] 4.3 Run npm run check and strict OpenSpec validation; sync and archive.

Integration checkpoint: PR to develop, green Quality checks, merge and local alignment. No production deployment or live smoke is performed here.
