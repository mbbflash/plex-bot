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

## Application version and changelog

- Versions have three numbers. Breaking or major changes raise the first (`x.0.0`), new
  features the second (`0.x.0`), fixes the third (`0.0.x`); the numbers after it restart
  from zero. Moving production to Cloudflare is 3.0.0.
- The first section of `CHANGELOG.md` is the version being prepared, marked
  `non rilasciata`. `src/domain/app-version.ts`, `package.json` and `package-lock.json`
  carry the same number. When the first section already has a date, open a new one.
- Every `feat:` and `fix:` PR adds an entry there, in Italian, for the people who use or run
  the bot, with the GitHub name of who made the change. Raise the pending version only if
  the change needs a larger increment than the one already planned since the last release.
- A `!` before the colon marks a breaking change. Chore, docs and test changes need no entry.
- The changelog is public. Describe security fixes in general terms until the version that
  contains them is live, and never include credentials, IDs or staging names.
- CI compares PR titles and commit subjects with the last released version, and refuses
  production releases whose version has no date.
- Never commit generated production metadata or run `build:metadata` as part of
  ordinary checks. Deploy CI generates it in its temporary checkout.

## Security review

- Every feature needs a security review of its changes and of the code they touch before
  it is published.
- A full audit with <https://github.com/cloudflare/security-audit-skill> is required for
  every major version, when access, webhook or user data handling changes, and at least
  every six months.
- Nothing is published with serious security problems still open.

## Production release process

Production releases happen only by merging a reviewed pull request from
`develop` into `main`.
Do not run a local production deployment unless the user explicitly authorizes an
incident response or manual recovery.

1. Confirm `develop` contains exactly the changes intended for the release and that the
   security review above is done.
2. On `develop`, through a pull request, replace `non rilasciata` with the release date in
   `CHANGELOG.md` and set the same `fallbackReleaseDate` in `src/domain/app-version.ts`.
3. Open a release pull request with base `main` and head `develop`.
4. Wait for `Release policy` and `Quality checks` to pass.
5. Merge the release pull request; do not bypass or cancel checks.
6. Monitor the `CI/CD` workflow triggered by the resulting push to `main`. It must complete both
   `Quality checks` and `Deploy production` successfully.
7. Verify the deployed Lambda in `eu-central-1`, the API Gateway endpoint, the
   Telegram webhook status, and any user-visible behavior changed by the release.
8. Tag the released `main` commit as `vX.Y.Z`.

The production workflow deploys the `plex-bot-prod` stack and then synchronizes
the Telegram command menu. Production credentials belong in the GitHub
`production` environment; never commit them or print their values in logs.

## Rollback

- Land the revert in `develop`, then release it through a new `develop` to `main`
  pull request using the same validation process.
- Do not reset, force-push, or rewrite `main` to undo a release.
- Confirm the rollback deployment and repeat the production verification steps.
