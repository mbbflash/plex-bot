## Context

The deployed bot currently creates a TMDB-backed metadata provider during Lambda initialization. Production treats `TMDB_API_TOKEN` as mandatory, so the missing GitHub environment secret causes every API Gateway invocation to fail with HTTP 502 even though metadata enrichment is intended to be non-blocking.

The existing `name-to-imdb` dependency already calls its `imdbFind` provider to resolve user searches. Exploratory calls confirmed that the provider returns the canonical IMDb ID, title, year, and IMDb media type for both title searches and direct `tt...` searches. An Italian query can resolve correctly while returning the English IMDb title, which is acceptable for `/richieste`. The same dependency also has a `metadata` provider backed by Cinemeta; that fallback and all TMDB use must be removed.

Request confirmation and persistence happen in separate Telegram updates and potentially separate Lambda containers. Telegram callback data cannot safely carry arbitrary titles because it is limited to 64 bytes. The design therefore cannot depend on in-memory state from the initial search or encode the title into the callback.

## Goals / Non-Goals

**Goals:**

- Restore production without requiring a TMDB credential.
- Use only `imdbFind` for external title identification and metadata.
- Preserve the current confirmation message containing only the Italian IMDb link.
- Persist IMDb title, year, content type, acquisition time, and source when available.
- Keep request creation, joining, and `/richieste` usable when IMDb metadata lookup fails.
- Progressively replace missing or legacy metadata as historical rows are viewed or joined.
- Remove TMDB, Cinemeta, `/crediti`, attribution assets, and deployment configuration.

**Non-Goals:**

- Guarantee an Italian title; the title returned by IMDb may be English.
- Adopt the commercial IMDb GraphQL API, bulk IMDb datasets, page scraping, or another metadata provider.
- Change Plex availability behavior, canonical request identity, pagination, filters, or administrative status transitions.
- Rewrite or delete historical request rows as a destructive migration.

## Decisions

### Use a normalized IMDb adapter with only `imdbFind`

The IMDb infrastructure boundary will expose a search result and a metadata result normalized to the bot's `movie | series` contract. Every `name-to-imdb` invocation will explicitly pass `providers: ['imdbFind']`; Cinemeta will never be queried. IMDb result types such as `feature`, `TV special`, `TV series`, and `TV mini-series` will be validated against the requested bot content type before persistence.

The adapter will validate IMDb IDs, accept only non-empty titles and four-digit years, apply a bounded deadline, and convert provider errors or malformed responses into an unavailable result. It will keep a small process-local cache keyed by canonical IMDb ID because `name-to-imdb` can omit `info.meta` on its own cache hits. The cache is an optimization only and correctness must not depend on Lambda reuse.

Alternatives considered:

- Keeping Cinemeta would retain a hidden third-party dependency and conflict with removing credits.
- The official IMDb API requires AWS Data Exchange credentials and a subscription.
- IMDb bulk datasets require a separate ingestion and indexing system.
- Scraping localized IMDb pages is brittle and outside the desired operational scope.

### Re-resolve metadata by IMDb ID at confirmation time

The initial title search will continue to produce the IMDb ID used in the unchanged confirmation message. When the user confirms, the callback handler will ask the IMDb adapter for metadata using that ID and known content type before saving the request. This works across Lambda cold starts, does not enlarge callback data, and was validated against the current `imdbFind` behavior.

If metadata lookup fails, request creation proceeds with the canonical ID and known content type. For season requests, the same series ID and type are used, and the season remains a separate part of request identity.

Alternatives considered:

- Carrying title text in callback data is unsafe for long or multibyte titles.
- Keeping pending lookups in memory fails across Lambda containers.
- Adding a persistent pending-request store would add infrastructure solely to bridge a Telegram interaction.

### Mark persisted metadata with its source

The request sheet will retain optional `title`, `year`, `content_type`, and `metadata_updated_at` fields and add an optional `metadata_source` field. Newly acquired values use `metadata_source = imdb`. Rows without that marker are treated as historical or legacy-source metadata and are eligible for IMDb replacement.

This marker avoids silently retaining TMDB-derived values after removing TMDB attribution. It is backward compatible because old rows may leave the field empty and old application versions ignore additional sheet columns.

### Enrich only visible historical rows and keep fallback non-blocking

`/richieste` will inspect at most the five rows on the requested page. A row already carrying complete IMDb-sourced metadata is rendered without a lookup. Otherwise the bot tries a direct IMDb-ID lookup, persists successful normalized values best-effort, and renders them immediately. Failure renders status, age, season when present, and the Italian IMDb link without placeholders or errors.

IMDb metadata is stable enough to be treated as fill-once for this use case; the TMDB-specific 24-hour retention refresh is removed. `metadata_updated_at` remains an acquisition audit field, not a mandatory refresh deadline.

### Remove the credits surface rather than replacing it

The `/crediti` command, `credits` callback action, Telegram command entry, document response, TMDB asset, and all associated tests will be deleted. The post-deploy command synchronization already replaces the complete Telegram command list, so the next successful production deployment removes `/crediti` from the Telegram menu and leaves `/start` and `/richieste`.

### Keep content type independent from metadata providers

`ContentType` will move from the TMDB-oriented metadata module to a neutral domain module shared by IMDb search, Plex availability, request persistence, start-menu selection, and season handling. Removing TMDB must not remove the type contract needed by the rest of the bot.

## Risks / Trade-offs

- [The undocumented IMDb suggestion endpoint changes or becomes unavailable] → Keep all metadata operations bounded and non-blocking; preserve canonical link-only behavior and retry prompts.
- [Removing Cinemeta lowers title-search recall] → Continue the existing retry flow that asks users to correct the title or specify the year.
- [IMDb returns an English rather than Italian title] → Accept the returned title as authoritative for display; never claim guaranteed localization.
- [`name-to-imdb` returns cached IDs without metadata] → Normalize behind an adapter-owned IMDb-ID cache and retry by ID when necessary.
- [Historical rows temporarily contain TMDB-derived fields] → Treat rows without `metadata_source = imdb` as eligible for replacement and avoid considering them current IMDb metadata.
- [A new sheet header is missing during rollout] → Document and verify the additive `metadata_source` header before production release; all other request fields remain backward compatible.
- [Rollback restores code that still requires TMDB] → Roll back through `develop` and a new release PR as required by repository policy, and configure `TMDB_API_TOKEN` first if the rollback target needs it.

## Migration Plan

1. Add the optional `metadata_source` header to the production request sheet and update the migration documentation.
2. Implement and validate the change on a dedicated `agent/...` branch, then merge it into `develop` through a pull request after `npm run check` passes.
3. Confirm the production GitHub environment no longer needs `TMDB_API_TOKEN` and that the release diff removes all TMDB and credits wiring.
4. Release only through a reviewed `develop` to `main` pull request and wait for `Release policy` and `Quality checks`.
5. Monitor `Deploy production`, confirm the `plex-bot-prod` Lambda initializes, verify the API Gateway webhook endpoint, Telegram webhook behavior, command synchronization, film/series request confirmation, and `/richieste` rendering.
6. Leave historical rows in place; enrich them lazily with `metadata_source = imdb` when accessed.

Rollback uses a revert landed in `develop` and released through a new `develop` to `main` pull request. No branch history is rewritten and no local production deployment is performed.

## Open Questions

None. The accepted behavior allows English IMDb titles, link-only fallback, removal of `/crediti`, and progressive historical enrichment.
