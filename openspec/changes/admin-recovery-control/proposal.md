## Why

Administrators need to accelerate request-log recovery temporarily without another deployment, then restore the selected thirty-minute background cadence.

## What Changes

- Add admin-only `/verifica_avvia`, `/verifica_ferma` and `/verifica_stato` in the configured admin chat, including bot suffix support.
- Persist recovery mode and tick bookkeeping in a dedicated Sheet control tab.
- Use a separately scheduled clock Lambda to trigger the existing serialized writer twice per minute while fast mode is active. Disable that clock schedule in normal mode.
- Preserve one due request per tick, bounded retries and all existing closed-request exclusions.
- Provision storage and runtime permissions through the production release workflow; extend release verification and bump application version to 2.2.

## Capabilities

### New Capabilities

- `admin-recovery-control`: Authorized durable start/stop/status controls and best-effort thirty-second recovery ticks.

### Modified Capabilities

- `request-lifecycle`: Normal thirty-minute recovery and temporary fast recovery share the same single writer.

## Impact

Bot command routing and registration, Sheet control storage, a clock Lambda and scoped EventBridge/Lambda runtime permissions, release preparation/verification, automated tests and documentation. Google Sheets remains the operational store; no new credentials or manual data preparation.
