## Context

Develop includes the completed bot features, while six Dependabot PRs still target an older dependency snapshot. The repository uses npm ci and Node 24 in CI; local tools must remain compatible with that runtime.

## Goals / Non-Goals

**Goals:** integrate the six already proposed versions, reproduce installation from the lockfile, verify the current bot and hooks, and remove superseded PRs after a successful develop merge.

**Non-Goals:** new bot functionality, major upgrades, unrelated dependency refreshes, production deployment, operational Sheets writes or new external setup.

## Decisions

1. Use one maintenance change on a fresh agent branch from develop. Consolidating manifest/lock changes avoids independently merging stale lockfiles; the six original PRs remain open until the replacement is integrated.
2. Retain existing dependency ranges and reconcile the exact reviewed lockfile entries from the five npm PRs against the current develop baseline. Reject overlapping entry changes and inspect the resulting diff and installed versions. This avoids caret ranges selecting newer unreviewed versions during resolution; npm ci validates the combined lockfile.
3. Verify the AWS action tag remotely, updating only its reference. Keep role, region, environment, permissions and production deployment condition intact. A develop merge must skip production deployment.
4. Run a clean npm ci, the complete npm run check and the existing commit hook. No new implementation-mirroring tests are needed for version changes. Keep application version 2.1 because this is maintenance.

## Risks / Trade-offs

- [New formatter/linter behavior] → Repair only violations introduced by the selected tools and inspect unrelated file churn before committing.
- [Transitive or optional native changes] → Inspect the lock diff and validate both local installation and Linux CI.
- [Action can only be exercised in a production job] → Verify the tag and workflow configuration now; runtime OIDC validation stays in the future authorized release.

## Migration Plan

No data migration. Merge the tested maintenance PR into develop, pull local develop and close #35, #36, #38, #39, #40 and #42 as superseded. For a regression, restore the affected manifest/action and lockfile through another scoped PR into develop. No production release is part of this change.

## Open Questions

None.
