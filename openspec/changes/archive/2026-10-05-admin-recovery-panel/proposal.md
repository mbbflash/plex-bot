## Why

The administrator cannot publish command posts in the admin channel. Recovery controls must be clickable in the existing request channel without requiring posting rights or a separate conversation.

## What Changes

- Publish one dedicated recovery control card with start/stop and refresh buttons in the configured admin channel.
- Edit the same card after manual controls, automatic completion and refresh; retain its reference across cold starts.
- Authorize each callback against current channel administrator membership and the canonical card reference.
- Provision storage and publish the initial card through the protected release workflow; keep existing commands as a secondary access path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `admin-recovery-control`: dedicated durable control card with authorized inline actions and current mode rendering.

## Impact

Recovery controller and callback router, a small Sheets panel-reference tab, release preparation/publication and verification, documentation and tests. Minor version increases to 2.4; no additional AWS resources or DynamoDB.
