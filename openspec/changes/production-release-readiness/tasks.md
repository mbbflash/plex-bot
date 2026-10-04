## 1. Preparation tooling

- [x] 1.1 Reconcile main release history and implement protected operations workflow.
- [x] 1.2 Implement validated additive Sheet preparation, retained backup and writer drain/restore.
- [x] 1.3 Implement sanitized post-release resource, webhook, metadata and API verification.
- [x] 1.4 Run focused migration tests and npm run check; integrate into develop through a green PR (#71, 43 suites / 448 tests).

## 2. Authorized rollout

Blocked: #73 merged into main, but deploy run 37221440515 stopped before production
mutation/deployment. The AWS role lacks required concurrency permissions; see
docs/production-release-blocker.md and the prepared additive IAM policy. Keep
rollout tasks incomplete until actual preparation, deployment and verification.

- [ ] 2.1 Run production preparation in the main release job before deployment and retain migration evidence.
- [ ] 2.2 Release develop into main through a PR with policy and quality checks; monitor deploy and command registration.
- [ ] 2.3 Run production verification, record evidence and limitations, synchronize local develop, and archive this change.
