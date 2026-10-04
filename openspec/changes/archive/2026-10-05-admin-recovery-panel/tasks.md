## 1. Panel implementation

- [x] 1.1 Add validated durable panel-reference storage and idempotent preparation.
- [x] 1.2 Implement canonical publication/edit/recreation and mode-transition refresh.
- [x] 1.3 Add authorized inline callbacks, router integration and meaningful failure/security tests.

## 2. Release preparation

- [x] 2.1 Publish initial panel through the protected drained-writer workflow and verify its saved message without new posts.
- [x] 2.2 Documentation and version 2.4 updated; specs synchronized, strict validation passed 16 items and npm run check passed 56 suites / 536 tests.
- [x] 2.3 Feature PR #89 and release PR #90 merged after green checks; subsequent diagnostics released through #91/#92.
- [x] 2.4 Deployment 37239383195 and protected verification 37239771081 succeeded for version 2.4 / build 223, canonical panel message 967, AWS/Sheets/Telegram/API; evidence and live-test limits recorded for archival and local synchronization.
- [x] 2.5 Sanitized diagnostics identified INVALID_REFERENCE after sending; canonical Telegram identity fix released through #93/#94. Initial inert text-only copies are documented and no unknown messages were deleted.
- [x] 2.6 Resolve configured channel names/whitespace to canonical numeric Telegram identity before persisting the panel and authorizing callbacks.
