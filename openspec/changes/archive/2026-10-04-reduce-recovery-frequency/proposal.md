## Why

The user prefers fewer scheduled recovery invocations and has selected a 30-minute interval. Preserve immediate delivery while slowing background recovery.

## What Changes

- Invoke scheduled admin-log recovery every 30 minutes instead of every minute.
- Retain one due row per execution, durable retries, immediate submission/join delivery and explicit resend.
- Align production verification and operational documentation with the new interval.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `request-lifecycle`: Persisted bounded recovery uses a 30-minute schedule.

## Impact

Serverless schedule, protected release verifier, recovery documentation and specification. Configuration maintenance only; application version stays 2.1. Google Sheets remains the operational store.
