## 1. Panel implementation

- [x] 1.1 Add validated durable panel-reference storage and idempotent preparation.
- [x] 1.2 Implement canonical publication/edit/recreation and mode-transition refresh.
- [x] 1.3 Add authorized inline callbacks, router integration and meaningful failure/security tests.

## 2. Release preparation

- [x] 2.1 Publish initial panel through the protected drained-writer workflow and verify its saved message without new posts.
- [x] 2.2 Documentation and version 2.4 updated; specs synchronized, strict validation passed 16 items and npm run check passed 55 suites / 530 tests.
- [x] 2.3 Feature PR #89 and release PR #90 merged after green checks; subsequent diagnostics released through #91/#92.
- [ ] 2.4 Monitor deployment, verify panel/AWS/Sheets/Telegram/API, record limits and archive the change; synchronize local branches.
- [ ] 2.5 Diagnose failed initial protected publication with sanitized stage/status/reason output and complete the release.
- [x] 2.6 Resolve configured channel names/whitespace to canonical numeric Telegram identity before persisting the panel and authorizing callbacks.
