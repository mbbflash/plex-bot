## 1. Prerequisite and domain contract

- [x] 1.1 Integrate `resolve-plex-endpoint-dynamically` into `develop` (or explicitly base this feature branch on that change), update `agent/add-matflix-status-command`, and verify the resolver and client APIs expected by this design.
- [x] 1.2 Add the `PlexServerStatus` domain port with the `up`, `unreachable`, and `unknown` results, plus a disabled implementation that returns `unknown` without network calls.
- [x] 1.3 Add unit tests for the status contract and disabled behavior.

## 2. Fresh Plex status probe

- [x] 2.1 Extend `PlexClient` with a lightweight fresh root probe that verifies the configured machine identifier while preserving the existing cached verification behavior used by availability searches.
- [x] 2.2 Implement the status adapter with one five-second abort budget across endpoint resolution, probe, invalidation, and at most one rediscovery retry.
- [x] 2.3 Map verified responses to `up`, qualifying DNS/TLS/network/timeout/HTTP 5xx exhaustion to `unreachable`, and discovery/auth/configuration/invalid-response/machine-mismatch failures to `unknown`.
- [x] 2.4 Coalesce only concurrent in-flight status probes and discard the result after completion so sequential commands always perform a new network probe.
- [x] 2.5 Add client and adapter tests covering fresh sequential probes, concurrent coalescing, no library or metadata requests, stale-endpoint recovery, the shared deadline, all classifications, and diagnostics free of sensitive infrastructure details.

## 3. Composition and Telegram command

- [x] 3.1 Build one shared `PlexClient` in the composition root and inject it into both `CachedPlexAvailability` and the `PlexServerStatus` adapter without sharing availability inventory or cooldown state.
- [x] 3.2 Extend the bot dependencies and message handler to execute the status check and send exactly one of the three specified user-safe result messages.
- [x] 3.3 Register lowercase `matflixstatus` with an Italian menu description in the shared Telegram command list.
- [x] 3.4 Add handler tests for `/matflixstatus`, `/matflixstatus@nome_bot`, manual `/MatflixStatus`, all three exact messages, one-message-only behavior, unrestricted users, and disabled Plex.
- [x] 3.5 Add command-menu and composition tests that verify registration and reuse of the single client instance.

## 4. Documentation and validation

- [x] 4.1 Update the README command documentation to explain that `/matflixstatus` reports reachability from the bot and does not guarantee streaming or host uptime.
- [x] 4.2 Run `npm run check` and resolve all formatting, lint, type, and test failures without using authenticated local Serverless commands.
- [x] 4.3 Verify the `up`, `unreachable`, and `unknown` paths in staging, including that messages and logs expose no token, URL, host, IP, port, machine identifier, payload, or raw server response.
- [x] 4.4 Push only `agent/add-matflix-status-command`, open a pull request targeting `develop`, and wait for `Quality checks`; leave production release to the separate `develop` to `main` workflow.
