# Repository agent instructions

These instructions apply to every automated agent working in this repository.

## Current storage decision

- On 25 December 2026, after measuring both platforms, the user chose Cloudflare Free for
  production: one Durable Object with its own SQLite database, limited to the EU. This
  supersedes the choice of AWS Lambda with DynamoDB made on 23 December 2026.
- Google Sheets stays as a live, read-only copy. AWS with DynamoDB is the fallback; code
  shared by both must keep working on Lambda and on Workers.
- Hosting and database must stay on Workers Free, which refuses requests above its quotas
  and never bills. Do not add paid services without a new decision.
- The live bot still runs on AWS with Google Sheets as its database. Moving it needs an
  explicit go-ahead from the user. Until then keep that path working.
- Try risky changes on staging first (`docs/cloudflare-staging.md`; `docs/staging.md`
  is the AWS alternative). Never point it at the production bot, spreadsheet or account.

## Protect `main`

- Never commit directly on `main`.
- Never push directly to `main`, even when GitHub allows it.
- Never force-push or rewrite `main` history.
- Never open a production pull request to `main` from any branch except `develop`.
- Create a dedicated branch for every change and merge it into `develop` through a pull request.
- Treat these rules as mandatory because GitHub may not enforce them.
- This repository is public. Never put credentials, personal data, real Telegram, AWS,
  Cloudflare or spreadsheet IDs, staging names or local paths in code, documents, commits
  or pull requests. Commit with a GitHub noreply address.

## Feature workflow

1. Start from an up-to-date `develop` with a clean working tree.
2. Create a branch named `agent/<short-description>`.
3. Make only the scoped changes and preserve unrelated user work.
4. Run `npm run check`. Ordinary development and test validation must not
   require Serverless authentication; authenticated Serverless commands are
   reserved for the production release workflow.
5. Commit the intended files explicitly and push only the feature branch.
6. Open a pull request targeting `develop` and wait for `Quality checks` to pass.
7. Merge the pull request into `develop`; this is an integration checkpoint and
   must not deploy production.

## Application version

- Every feature PR uses a `feat:` (or `feat(scope):`) title/commit and increments
  the minor in `src/domain/app-version.ts`, updating `fallbackReleaseDate` to the
  current ISO date. Breaking features may increment the major instead.
- Fix, chore, and test changes keep the application version; the build count
  identifies each deployment. The initial application version is 2.1.
- CI checks PR titles and commit subjects against the actual base/head version.
  Merely touching the version file is insufficient.
- Never commit generated production metadata or run `build:metadata` as part of
  ordinary checks. Deploy CI generates it in its temporary checkout.

## Production release process

Production releases happen only by merging a reviewed pull request from
`develop` into `main`.
Do not run a local production deployment unless the user explicitly authorizes an
incident response or manual recovery.

1. Confirm `develop` contains exactly the changes intended for the release.
2. Open a release pull request with base `main` and head `develop`.
3. Wait for `Release policy` and `Quality checks` to pass.
4. Merge the release pull request; do not bypass or cancel checks.
5. Monitor the `CI/CD` workflow triggered by the resulting push to `main`. It must complete both
   `Quality checks` and `Deploy production` successfully.
6. Verify the deployed Lambda in `eu-central-1`, the API Gateway endpoint, the
   Telegram webhook status, and any user-visible behavior changed by the release.

The production workflow deploys the `plex-bot-prod` stack and then synchronizes
the Telegram command menu. Production credentials belong in the GitHub
`production` environment; never commit them or print their values in logs.

## Rollback

- Land the revert in `develop`, then release it through a new `develop` to `main`
  pull request using the same validation process.
- Do not reset, force-push, or rewrite `main` to undo a release.
- Confirm the rollback deployment and repeat the production verification steps.
