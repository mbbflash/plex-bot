## Why

The bot currently confirms forwarding before its admin log exists. A send failure leaves an open row whose retry does not repair delivery. Users must receive truthful feedback and the same request must remain recoverable.

## What Changes

- Persist delivery state and reproducible log context in the same Sheets row as the request.
- Send admin text without buttons, persist its canonical reference, activate buttons, then mark delivered and confirm forwarding.
- Recover on creation, join/already-joined, duplicate confirmation, resend and a minute schedule on the same serialized bot function.
- Persist attempts/backoff; after five automatic attempts retain failed state and emit CloudWatch metrics/alarm independently of Telegram.
- Reuse known references on retry; explicit resend replaces a reference only after its new message is associated.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `request-lifecycle`: delivery state, truthful confirmations, reproducible logs and recovery.

## Impact

Depends on integrated instance identity and Sheets serialization. Changes row columns, shared delivery service, handlers, scheduled entrypoint and monitoring resources. No DynamoDB, lease protocol or cross-store transaction. Satisfied movie logging remains best-effort and personal notification recovery is out of scope. Targets develop, with live activation reserved for a future release.
