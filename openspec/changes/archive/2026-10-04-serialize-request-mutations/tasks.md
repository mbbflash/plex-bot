## 1. Plan and serialization

- [x] 1.1 Reconcile all artifacts with Sheets and integrated identity specs.
- [x] 1.2 Implement process-wide update queue and a separate mutation queue, releasing after errors.
- [x] 1.3 Set reservedConcurrency 1 and verify configuration offline.

## 2. Durable actions and state

- [x] 2.1 Validate action_ids, historical action lookup and cell size limits.
- [x] 2.2 Guard saveRequest against collisions/retries and reread lost append responses.
- [x] 2.3 Make addUser idempotent, check open status and return persisted membership.
- [x] 2.4 Propagate callback IDs through create/join/admin/satisfied rows and reject redelivery reopenings.
- [x] 2.5 Prevent false confirmations on write errors or ambiguity.

## 3. Verification and integration

- [x] 3.1 Add offline collision report and document headers, one writer, maintenance and timeout/throttling limits.
- [x] 3.2 Test concurrent create/join/close, failed and lost writes, and cold-start/closed-history redelivery.
- [x] 3.3 Run npm run check, strict validation, sync specs and archive.

Integration checkpoint: PR to develop with green Quality checks, merge and local alignment. Live concurrency/webhook checks belong to a future authorized release; no deploy here.
