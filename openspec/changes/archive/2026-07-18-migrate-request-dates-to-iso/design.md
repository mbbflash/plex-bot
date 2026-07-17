## Context

The bot currently persists timestamps as `DD MMMM YYYY @ HH:mm`, which embeds a translated month name and loses the original UTC offset. Moment then reparses those strings using process-global locale state. The Google Sheet contains 42 known rows, so a controlled bulk rewrite is simpler and safer than retaining indefinite legacy parsing.

## Goals / Non-Goals

**Goals:**

- Persist every new request timestamp as a canonical UTC ISO-8601 string.
- Parse only ISO-8601 timestamps in runtime request flows.
- Render every user-facing relative age in Italian without global locale state.
- Preserve chronological sorting and avoid exposing `Invalid date` for malformed rows.

**Non-Goals:**

- Automatically mutate the production Google Sheet.
- Preserve runtime support for localized legacy timestamp strings after migration.
- Change the timezone of the historical instants; supplied wall-clock values are interpreted in `Europe/Rome` before conversion to UTC.

## Decisions

1. **Canonical UTC ISO-8601 storage** — New rows use `fromUnixTime(message.date).toISOString()`, producing strings such as `2026-07-17T20:18:00.000Z`. UTC makes ordering and parsing independent of Lambda or spreadsheet locale and timezone.

2. **One-time bulk migration before deployment** — The 42 supplied timestamps are converted from `Europe/Rome` wall-clock time to UTC with historical CET/CEST offsets. Runtime code then accepts only ISO timestamps. A compatibility parser was rejected because all known data can be migrated at once and dual parsing would prolong ambiguity.

3. **date-fns with explicit per-call Italian locale** — Replace Moment with date-fns. Relative output uses `formatDistanceToNow(date, { addSuffix: true, locale: it })`; no process-global locale is used.

4. **Safe invalid-row behavior** — Central timestamp parsing validates `parseISO`. Invalid rows sort after valid rows and display a neutral Italian fallback (`data non disponibile`) instead of leaking a library error string.

5. **Remove `timeFormat` plumbing** — Once both storage and parsing are ISO-only, the format string and its dependency injection through bot handlers no longer serve a purpose.

## Risks / Trade-offs

- [Code deployed before Sheet migration] → `/richieste` would show the invalid-date fallback for legacy rows; migrate the column before releasing the code.
- [Google Sheets auto-converts pasted ISO text] → Set the timestamp column to plain text before pasting, or verify the stored cell text remains the supplied ISO value.
- [A malformed future row] → Keep validation and the Italian fallback so one bad cell does not break the entire response.

## Migration Plan

1. Set the Sheet timestamp column to plain text and replace all 42 values with the supplied ISO-8601 column.
2. Spot-check the first, a winter row, a summer row, and the last row.
3. Deploy the date-fns implementation through the normal feature-to-`develop` workflow.
4. Verify `/richieste` returns Italian relative ages and that a newly created row contains a UTC ISO string.
5. Roll back code through the normal release process if necessary; do not revert the Sheet because ISO values are the new canonical representation.

## Open Questions

None.
