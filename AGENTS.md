# Repository agent instructions

These instructions apply to every automated agent working in this repository.

## Protect `main`

- Never commit directly on `main`.
- Never push directly to `main`, even when GitHub allows it.
- Never force-push or rewrite `main` history.
- Create a dedicated branch for every change and merge it through a pull request.
- Treat these rules as mandatory because GitHub does not enforce the repository ruleset on this private Free-plan repository.

## Production release process

Production releases happen only by merging a reviewed pull request into `main`.
Do not run a local production deployment unless the user explicitly authorizes an
incident response or manual recovery.

1. Start from an up-to-date `main` with a clean working tree.
2. Create a branch named `agent/<short-description>`.
3. Make only the scoped changes and preserve unrelated user work.
4. Run `npm run check`. For deployment configuration changes, also run a
   non-deploying Serverless package build when practical.
5. Commit the intended files explicitly and push only the feature branch.
6. Open a pull request targeting `main` and wait for `Quality checks` to pass.
7. Merge the pull request; do not bypass or cancel required checks.
8. Monitor the `CI/CD` workflow triggered by the merge. It must complete both
   `Quality checks` and `Deploy production` successfully.
9. Verify the deployed Lambda in `eu-central-1`, the API Gateway endpoint, the
   Telegram webhook status, and any user-visible behavior changed by the release.

The production workflow deploys the `plex-bot-prod` stack and then synchronizes
the Telegram command menu. Production credentials belong in the GitHub
`production` environment; never commit them or print their values in logs.

## Rollback

- Roll back with a new revert pull request and the same validation process.
- Do not reset, force-push, or rewrite `main` to undo a release.
- Confirm the rollback deployment and repeat the production verification steps.
