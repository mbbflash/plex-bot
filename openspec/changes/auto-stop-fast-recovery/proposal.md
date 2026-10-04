## Why

Fast recovery currently keeps polling an empty backlog until an administrator stops it. Automatically restoring the normal cadence avoids unnecessary requests after legacy repair while retaining future delivery retries.

## What Changes

- Stop fast mode after a successful recovery tick confirms no automatically retryable open deliveries remain.
- Keep fast mode during future retry waits and storage failures; exhausted deliveries require explicit intervention and do not keep the fast timer alive.
- Preserve manual controls and the normal thirty-minute schedule.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `admin-recovery-control`: automatically restore normal mode when the recoverable backlog is drained.

## Impact

Recovery controller, Sheet request-store eligibility query, integration tests and operational documentation. Application minor version increases; no new AWS resources or storage migration.
