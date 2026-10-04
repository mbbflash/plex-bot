# Production release: permission blocker resolved

## Current production state

Release [#94](https://github.com/duckyb/plex-bot/pull/94) deployed **2.4, build 223**
from main `3ad94fa1834a516916737e4008eaab5bee35494b` on 5 October 2026 (Europe/Rome).
[Deployment 37239383195](https://github.com/duckyb/plex-bot/actions/runs/37239383195)
and [verification 37239771081](https://github.com/duckyb/plex-bot/actions/runs/37239771081)
passed. The dedicated inline control card is published in HUB Richieste;
canonical message `967` was verified without sending another post. Normal
thirty-minute cadence, disabled fast rule, concurrency one, `UPDATE_COMPLETE`,
both alarms OK, 75 valid rows without missing admin references, webhook pending
count zero and API 200 were verified. Automated validation passes 56 suites / 536
tests; start/stop buttons were not manually exercised in production.
Initial publication attempts failed when persisting a nonnumeric configured
channel identity. The fix resolves and stores Telegram's canonical numeric ID.
Those attempts left inert cards without buttons; only the saved card is active.
Telegram retains historical last-error timestamp `1791150099`; its cause is not
established by this verification. See [admin-recovery-control.md](admin-recovery-control.md).

## Previous automatic-stop release

Release [#87](https://github.com/duckyb/plex-bot/pull/87) deployed **2.3, build 212**
from main `4ef9f174ce251ded4384704f5d41537fc62fb0a2` on 4 October 2026.
[Deployment 37233447305](https://github.com/duckyb/plex-bot/actions/runs/37233447305)
and [verification 37233629440](https://github.com/duckyb/plex-bot/actions/runs/37233629440)
passed: normal thirty-minute cadence, disabled fast rule, concurrency one,
ready stack, both alarms OK, 75 valid rows without missing admin references,
webhook pending count zero and API 200. Fast recovery now stops automatically
when its retryable backlog drains. Automated validation passed 49 suites / 494
tests; automatic completion was not manually exercised in production.

## Previous admin-controls release

Release [#84](https://github.com/duckyb/plex-bot/pull/84) deployed **2.2, build 207**
from main `b8390f5290a732c13d5a0409bb2821d0123f4efa` on 4 October 2026.
[Deployment 37231842093](https://github.com/duckyb/plex-bot/actions/runs/37231842093)
and [verification 37232363381](https://github.com/duckyb/plex-bot/actions/runs/37232363381)
passed. The durable recovery mode is normal: thirty-minute recovery enabled,
fast rule disabled with its correct clock target. Both alarms are OK, concurrency
is one, stack is ready, API returns 200 and webhook pending count is zero.
All 75 rows are valid without missing admin references. The configured admin
panel is a channel with command access through channel posts; manual start/stop
was not exercised. Automated validation passed 48 suites / 484 tests.
The historical webhook last-error timestamp remains `1791142199`.
See [admin-recovery-control.md](admin-recovery-control.md) for operation and limits.

## Previous thirty-minute release

Release [#81](https://github.com/duckyb/plex-bot/pull/81) deployed application
**2.1, build 202** from main `20865da95170f09bcb58f9c051b3adcd5059db15`.
[Deployment 37229009376](https://github.com/duckyb/plex-bot/actions/runs/37229009376)
and [verification 37229166505](https://github.com/duckyb/plex-bot/actions/runs/37229166505)
succeeded on 4 October 2026. Recovery now uses `rate(30 minutes)`, at most one
due row per execution; interactive delivery remains immediate. Lambda concurrency
is one, stack is ready, both alarms are OK, webhook pending count is zero and the
API returned 200. The Sheet has 75 rows with no invalid rows or collisions;
one open row (37) still lacked an admin reference at verification.
Telegram reported historical last-error timestamp `1791142199`; this verification
does not establish its cause. The earlier clean-webhook result below is historical.

## Original verified readiness release

On 4 October 2026 the administrator's policy change unblocked preparation and
deployment. The initial verified readiness release was application **2.1, build 197**, deployed from
main commit `5c9681aa60bc7e0831afbab6155f1492144df68e` through release
PR [#78](https://github.com/duckyb/plex-bot/pull/78).

- [Deployment run 37226470439](https://github.com/duckyb/plex-bot/actions/runs/37226470439) passed Quality checks, Deploy production, command registration and writer restoration.
- [Verification run 37226631982](https://github.com/duckyb/plex-bot/actions/runs/37226631982) passed at 19:01 UTC: Lambda active on `nodejs24.x`, reserved concurrency one, stack `UPDATE_COMPLETE`, enabled minute schedule targeting the deployed function, both delivery alarms `OK`.
- All 74 historical Sheet rows are preserved and have request IDs. Required headers and `season_contexts` are present; consistency checks found no malformed rows or collisions. The original worksheet remains in backup sheet `1036259264`, created by run `37221440515` attempt 2. Later preparation runs detected the migration already applied and made no further migration writes.
- Telegram webhook matches API Gateway, has zero pending updates and no reported last error. Commands are `start`, `richieste`, `matflixstatus`, `about`; `crediti` is absent. The deployed package contains build 197. A message-free API update returned HTTP 200 with `{ "ok": true }`.
- Automated validation passed 43 suites / 448 tests. No local production deployment, secret export, fabricated request or verification message to users was used.

At verification, two legacy open rows (worksheet rows 28 and 32) still lacked
admin references. Scheduled recovery processes at most one due row per minute;
this snapshot does not prove the entire legacy backlog is repaired. Interactive
and failure-injection checks not exercised live are retained in
[release-verification.md](release-verification.md).

## Incident history

The first attempt of release run `37221440515` stopped before Sheet migration
or deployment. Cleanup confirmed `AccessDeniedException` for
`lambda:PutFunctionConcurrency` on `plex-bot-prod-bot` under
`plex-bot-production-deploy`. Attempt 2 succeeded after the administrator's policy
update, retaining the approved main revision and the protected OIDC workflow.

Verification run `37224902104` stopped during AWS checks. Sanitized diagnostics
in run `37225771868` identified denied `events:ListRuleNamesByTarget`, an
unnecessary global listing. PRs #77 and #78 changed verification to discover
the rule through this stack's CloudFormation resources and inspect its enabled
rate and exact Lambda target with `DescribeRule` and `ListTargetsByRule`.
The policy no longer requests the global listing. Final verification succeeded
without bypassing checks or requiring that additional account-wide permission.

## Future operations

Keep the additive policy in `production-release-permissions.json` alongside
the existing deployment policy and repository/environment trust restriction.
No further administrator action is currently required for the verified release.
Credentials remain in the GitHub `production` environment; production operations
run against main through OIDC.

For another read-only verification, dispatch:

```text
gh workflow run ci-cd.yml --ref main -f operation=verify
```

Preparation is additive, backed up and serialized by draining/restoring the
Lambda writer. It must not overlap independent polling or manual Sheet edits.
Rollback follows a revert PR into develop and a new develop-to-main release;
never reset history or push directly to main.
