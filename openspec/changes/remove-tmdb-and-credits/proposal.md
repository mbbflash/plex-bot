## Why

Production currently cannot initialize without a `TMDB_API_TOKEN`, while the bot already resolves every request to a canonical IMDb ID. Replacing TMDB enrichment with the metadata returned by the existing IMDb search removes an unnecessary credential and attribution surface, restores a non-blocking deployment, and keeps `/richieste` readable without changing the confirmation flow.

## What Changes

- Restrict title resolution to the `imdbFind` provider and remove the hidden Cinemeta fallback.
- Resolve title, year, and content type through `imdbFind`, including direct lookups by IMDb ID when a request is confirmed or a historical row needs enrichment.
- Keep user confirmations unchanged: the bot continues to show only the Italian IMDb link and the existing action buttons.
- Persist IMDb-derived title, year, type, acquisition time, and source when available; preserve link-only fallback behavior when metadata lookup fails.
- Progressively enrich historical request rows from their IMDb IDs without blocking `/richieste` or request submission.
- Remove TMDB clients, caching rules, configuration, environment variables, deployment wiring, assets, attribution, and tests.
- **BREAKING** Remove the `/crediti` command and its callback route from the bot and Telegram command menu.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `localized-content-metadata`: Replace TMDB-specific lookup, credentials, freshness, and attribution requirements with non-blocking IMDb metadata lookup by canonical IMDb ID.
- `my-requests`: Show IMDb-derived title and year when available, retain season labels and link-only fallback, and progressively enrich historical rows from IMDb.
- `request-lifecycle`: Persist optional metadata returned by IMDb when creating or joining requests while keeping the confirmation message limited to the Italian IMDb link.

## Impact

- Affects IMDb lookup adapters, request submission, historical enrichment, request persistence, `/richieste` formatting, bot command routing, Telegram command registration, and production deployment configuration.
- Removes the TMDB implementation modules, approved-logo asset, credits module, and their dedicated test suites.
- Changes the Google Sheet metadata contract to identify IMDb as the metadata source while remaining compatible with historical rows that lack the new source marker.
- Removes `TMDB_API_TOKEN` and `TMDB_DEV_API_TOKEN` from all environments and eliminates the production startup failure caused by the missing secret.
