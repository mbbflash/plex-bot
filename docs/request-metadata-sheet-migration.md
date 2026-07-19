# Request metadata Sheet migration

The request-history rollout adds optional IMDb metadata to the first
worksheet used by each bot environment. Complete this additive Sheet change
before deploying application code that writes the new fields.

## Required headers

Append these headers exactly once to the existing header row, without renaming,
reordering, or deleting existing columns:

1. `title`
2. `year`
3. `content_type`
4. `metadata_updated_at`
5. `metadata_source`

Existing rows may leave every new cell empty. The application treats those rows
as legacy records and progressively enriches only requests shown to users.

## Release checklist

1. Back up or export the development worksheet.
2. Append the five headers to the development worksheet and verify their exact
   spelling.
3. Run the controlled development checks for a new request, an open legacy row,
   and a closed legacy row. Confirm that identity, creator, timestamp, users, and
   status are unchanged by metadata-only updates.
4. Before the release pull request is merged, back up or export the production
   worksheet and append the same five headers.
5. Verify the production header row before deployment. Do not run a bulk
   backfill and do not copy development data into production.

The values are strings in Google Sheets: `content_type` is `movie` or `series`,
`year` is a four-digit year when available, and `metadata_updated_at` is an ISO
8601 UTC timestamp. `metadata_source` is `imdb` for values acquired through
`imdbFind`; a blank value identifies a legacy row eligible for progressive
replacement. Never place raw provider responses in the Sheet.
