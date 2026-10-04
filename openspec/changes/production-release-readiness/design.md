## Context

The release is authorized. Sheets remains the operational store. Existing production credentials are available only in the GitHub production environment; no secret is exported locally.

## Goals / Non-Goals

Goals: preserve existing data, drain the old writer, prepare all required columns and seasonal context storage, and collect sanitized release evidence.

Non-goals: deploy locally, fabricate user requests, delete or merge historical rows, or prove every interactive Telegram scenario through infrastructure checks.

## Decisions

- Use the existing production OIDC role and AWS CLI. Preparation runs in the main release job before deployment, since production permits only main and the current collaborator cannot modify environment policy. Manual preparation/verification also require main. Read Lambda configuration in memory and reuse its Google and Telegram credentials; never print configuration or raw API errors.
- Preparation sets reserved concurrency to zero, waits longer than the configured timeout, validates the snapshot and deterministic ID plan, and duplicates the original worksheet as a retained backup before writing. Only missing headers and request IDs change. Compare existing cells again before applying IDs and verify them afterward.
- Restore reserved concurrency one in a finally block and a workflow cleanup step. Telegram retries throttled requests; do not remove its webhook or discard updates.
- Verification checks stack/function state, concurrency, EventBridge and alarms, Sheets consistency, webhook/menu, packaged build metadata and an empty API update. It sends no user messages and creates no request records.
- Reconcile main history through the dedicated develop PR. Release only through a develop-to-main PR after policy and quality checks.

## Risks / Trade-offs

- Independent polling/manual editors cannot be fenced by Lambda concurrency; confirm no local production poller and prohibit manual edits during preparation. Snapshot comparison detects changes before ID application.
- A runner termination may delay cleanup; the always-run workflow cleanup restores concurrency, with manual recovery available through the same AWS role.
- Conflicting legacy data aborts preparation with row numbers. Resolve explicitly rather than silently deleting history.
- Infrastructure smoke checks complement automated integration tests; they do not prove every live interactive or failure scenario.

## Migration Plan

Integrate operations into develop, release via main PR, run preparation inside the protected deployment job before activating new code, run verification, and record evidence. A failed preparation stops deployment and restores the old writer. Additive fields and backups are retained on rollback; application rollback follows the normal develop-to-main process.
