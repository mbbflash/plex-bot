## 1. Runtime controls

- [x] 1.1 Implement validated durable Sheet control state and authorized admin start/stop/status commands.
- [x] 1.2 Implement serialized fast-tick gating, separate clock adapter and scoped command registration.

## 2. Provisioning and validation

- [x] 2.1 Provision the isolated clock, named disabled rule and scoped runtime IAM; prepare control storage and extend protected verification.
- [x] 2.2 Cover authorization, durable mode/tick boundaries, interrupted control and clock isolation with meaningful tests; bump version to 2.2 and synchronize specs/docs (48 suites / 484 tests passed; 16 OpenSpec items valid).
- [ ] 2.3 Run strict OpenSpec validation and npm run check; integrate a green feature PR into develop.

## 3. Release

- [ ] 3.1 Release develop into main, monitor deployment and verify deployed resources and scoped admin menu.
- [ ] 3.2 Record verification limits, archive the completed change and synchronize local branches.
