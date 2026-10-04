## Why

Six Dependabot pull requests remain open against develop and predate the integrated bot changes. Integrating their patch/minor updates in one reviewed maintenance checkpoint prevents stale lockfile merges and verifies the combined toolchain against the current code.

## What Changes

- Update google-auth-library to 10.9.1, prettier to 3.9.6, lint-staged to 17.2.0, oxlint to 1.76.0 and @types/node to 26.1.2, retaining caret ranges and reconciling package-lock.json.
- Update aws-actions/configure-aws-credentials to the verified v6.3.0 reference.
- Validate the installed dependency graph, ordinary checks, precommit hooks and develop CI; close superseded PRs only after integration succeeds.

## Capabilities

### New Capabilities

- `dependency-maintenance`: reproducible validation and integration of dependency updates without activating production changes.

### Modified Capabilities

None. Bot behavior, application version and operational storage requirements are unchanged.

## Impact

package.json, package-lock.json and the deployment workflow action reference. Node 24 remains the supported runtime. The work requires no external intervention, Sheets changes, production credentials or deployment. Existing PRs #35, #36, #38, #39, #40 and #42 are superseded after the dedicated agent branch merges into develop.
