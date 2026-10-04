## 1. Selected updates

- [x] 1.1 Review all six original PR diffs and verify the AWS action tag.
- [x] 1.2 Update the five npm package ranges and reconcile the lockfile without unrelated refreshes.
- [x] 1.3 Update the action reference while preserving the production release boundary.

## 2. Validation and integration

- [x] 2.1 Perform a clean npm ci and confirm all selected installed versions on Node 24.
- [x] 2.2 Run npm run check, inspect the complete diff and validate OpenSpec strictly.
- [ ] 2.3 Commit explicitly, validate hooks, integrate a PR into develop after Quality checks pass, align local develop and close the six superseded PRs.
- [ ] 2.4 Synchronize the maintenance spec and archive the completed change after integration, publishing the final task status through a documentation PR to develop.
