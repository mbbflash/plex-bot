## 1. Panel implementation

- [x] 1.1 Add validated durable panel-reference storage and idempotent preparation.
- [x] 1.2 Implement canonical publication/edit/recreation and mode-transition refresh.
- [x] 1.3 Add authorized inline callbacks, router integration and meaningful failure/security tests.

## 2. Release preparation

- [x] 2.1 Publish initial panel through the protected drained-writer workflow and verify its saved message without new posts.
- [x] 2.2 Documentation and version 2.4 updated; specs synchronized, strict validation passed 16 items and npm run check passed 55 suites / 530 tests.
- [ ] 2.3 Integrate a green feature PR into develop and release develop to main.
- [ ] 2.4 Monitor deployment, verify panel/AWS/Sheets/Telegram/API, record limits and archive the change; synchronize local branches.
- [ ] 2.5 Diagnose failed initial protected publication with sanitized stage/status/reason output and complete the release.
