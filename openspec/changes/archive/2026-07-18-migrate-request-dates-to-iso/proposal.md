## Why

Request timestamps are stored as localized display strings, so parsing depends on whichever global Moment locale happens to be active. Mixed English and Italian month names can therefore produce `Invalid date`, while the current bundled Lambda falls back to English relative-time output.

## What Changes

- Store timestamps for new requests as locale-independent ISO-8601 instants.
- Replace Moment with date-fns for timestamp creation, parsing, sorting, and relative-time formatting.
- Always render user-facing relative dates in Italian.
- Require the existing spreadsheet timestamp column to be bulk-rewritten to ISO-8601 before deployment.
- Handle unreadable legacy timestamps without sending `Invalid date` to users.

## Capabilities

### New Capabilities

- `request-timestamps`: Defines canonical ISO-8601 timestamp storage, the one-time bulk migration, and safe handling of invalid stored values.

### Modified Capabilities

- `my-requests`: Requires relative request ages returned by `/richieste` to always use Italian localization.

## Impact

- Affects request construction and formatting in `src/domain/request.ts` and duplicate-request messages in `src/bot/handlers/callback-query-handler.ts`.
- Replaces the runtime `moment` dependency with `date-fns` and removes global locale initialization.
- Adds regression coverage for ISO storage, invalid rows, sorting, and Italian relative output.
- Requires a one-time, user-managed rewrite of the 42 existing Google Sheet timestamp cells before deployment.
