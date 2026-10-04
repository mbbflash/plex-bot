## Why

The approved develop backlog needs additive production Sheet preparation and a verified release. Production AWS credentials are available through GitHub OIDC rather than the local terminal.

## What Changes

- Reconcile previous main release merges into develop without changing application behavior.
- Add a manually dispatched production operations workflow for preparation and read-only verification.
- Drain the Lambda writer, preserve a Sheet backup, validate historical requests, add required headers and durable IDs, then restore single-writer operation.
- Verify the deployed stack, concurrency, schedule, alarms, webhook, command menu and API response without creating test requests or messaging users.

## Capabilities

### New Capabilities

- `production-readiness`: Repeatable, credential-safe operational preparation and verification.

### Modified Capabilities

None.

## Impact

GitHub Actions, release scripts, production Lambda concurrency and additive Google Sheets migration. No application feature or version change; no local deployment or direct main push.
