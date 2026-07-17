## 1. Date infrastructure

- [x] 1.1 Replace the Moment dependency with date-fns and remove the global Moment locale setup
- [x] 1.2 Store new Telegram request timestamps as canonical UTC ISO-8601 values
- [x] 1.3 Parse, validate, sort, and format ISO timestamps with explicit Italian localization and an invalid-value fallback

## 2. Bot integration

- [x] 2.1 Use the shared Italian relative-age formatter in duplicate-request messages
- [x] 2.2 Remove the obsolete `timeFormat` configuration and dependency plumbing

## 3. Verification

- [x] 3.1 Add tests for ISO storage, Italian relative ages, chronological sorting, and invalid ISO values
- [x] 3.2 Update affected handler and runtime tests
- [x] 3.3 Run `npm run check` and validate the OpenSpec change
