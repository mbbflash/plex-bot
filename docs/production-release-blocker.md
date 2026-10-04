# Production release blocked by AWS permissions

## Update after administrator policy change

The initial permission blocker was resolved on retry attempt 2 of run
`37221440515`: production Sheet preparation, Serverless deployment, Telegram
command registration and concurrency restoration all succeeded. Release #73 is
now deployed, application 2.1 with build 188. All 74 historical rows have request
IDs; the original worksheet is retained in backup sheet `1036259264`, and required
headers plus `season_contexts` are present.

Post-release verification run `37224902104` stopped within the AWS resource
checks. Diagnostic run `37225771868` identified `AccessDeniedException` on
`events:ListRuleNamesByTarget`, an unnecessary account-wide listing. Verification
now discovers the schedule through this stack's CloudFormation resources and
checks its enabled rate and exact Lambda target using scoped rule reads. The
policy no longer requests the global listing. The deployment itself remains
successful; no resource check is bypassed and no credential or raw provider error
is printed. The history
and recovery instructions below describe the original failure, not the current
deployment state.

Status on 4 October 2026:

- Release PR [#73](https://github.com/duckyb/plex-bot/pull/73) merged into main at `d88820f4ff00221cd52f8a8adcf3a085c146bfbe` after Release policy and Quality checks passed.
- Main [CI/CD run 37221440515](https://github.com/duckyb/plex-bot/actions/runs/37221440515) passed Quality checks (43 suites / 448 tests) but stopped during preparation, before Serverless deployment and Telegram command registration.
- Preparation stopped at protected Lambda configuration retrieval, before draining the writer or accessing Sheets. Cleanup explicitly reported `AccessDeniedException` for `lambda:PutFunctionConcurrency` on `plex-bot-prod-bot` under role `plex-bot-production-deploy`.
- No operational Sheet headers, IDs, rows, backups or context tabs were changed. Neither concurrency modification succeeded. The previous deployed bot remains in production; repository main is ahead of the deployed release.
- The existing production API returned HTTP 200 with `{ "ok": true }` for a message-free `{ "update_id": 0 }` smoke update after the failed deploy. This confirms the previous endpoint responds; it does not verify the new features or every Telegram flow.
- Read-only Sheet preflight found 74 rows, no malformed rows or collisions, and three open requests without admin references (worksheet rows 7, 28, 32). Scheduled recovery will handle those only after successful deployment.

## Required administrator action

An AWS administrator must review and attach the additive policy in
`production-release-permissions.json` to `plex-bot-production-deploy`, retaining
the existing deployment policy and its repository/environment trust restriction.
The file covers the operations and new infrastructure required by this release;
only PutFunctionConcurrency denial has been confirmed individually. Existing
permissions may already cover some listed actions. Review any permission boundary
or organization policy that could still deny them. This policy grants no IAM role
administration, wildcard write access, unrelated Lambda access or access outside
the service's production resource prefixes.
DeleteFunctionConcurrency is included for CloudFormation rollback to the previous
configuration without a reservation; it does not delete the Lambda function.

The current GitHub collaborator has push access but lacks repository administration.
The production environment remains main-only. A rejected operations run on develop
did not execute any production action. No local AWS credential or Serverless
provider key is available; browser access to the AWS console was denied.

## Resume after permissions are corrected

1. Rerun the failed deploy job in run `37221440515`, preserving the approved main revision:
   `gh run rerun 37221440515 --failed`.
2. Confirm preparation validates and backs up Sheets, adds required headers/context storage, fills only missing IDs and restores concurrency one.
3. Wait for Deploy production and Register Telegram commands to succeed.
4. Dispatch protected verification:
   `gh workflow run ci-cd.yml --ref main -f operation=verify`.
5. Verify the deployed code/build, stack, Lambda concurrency, minute schedule and alarms, Sheets, Telegram webhook/menu and API response. Check recovery and interactive scenarios from `release-verification.md`; record actual evidence.
6. Complete and archive OpenSpec `production-release-readiness` only after rollout and verification succeed. Never mark this release deployed based solely on the merged PR.

The concurrency setter is required by both controlled preparation and the new
single-writer Lambda configuration. Removing the setting would violate the storage
design and is not a supported workaround. Production rollback, if needed, follows
the develop-to-main revert release process; no history reset or direct main push.

Permission references: [Lambda](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awslambda.html),
[CloudWatch](https://docs.aws.amazon.com/service-authorization/latest/reference/list_cloudwatch.html),
[EventBridge](https://docs.aws.amazon.com/service-authorization/latest/reference/list_eventbridge.html).
EventBridge verification uses scoped DescribeRule and ListTargetsByRule against
the rule discovered in the service's CloudFormation stack. No account-wide
EventBridge listing permission is required.
