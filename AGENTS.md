# Repository agent instructions

These instructions apply to every automated agent working in this repository.

## Current storage decision

- On 25 December 2026, after measuring both platforms, the user chose Cloudflare Free for
  production: one Durable Object with its own SQLite database, limited to the EU. Do not add a
  second platform or database.
- Google Sheets is only a report for people, written by the bot and never read back, plus the
  source from which the data of the previous bot is imported. It is never a database nor a fallback.
- Hosting and database must stay on Workers Free, which refuses requests above its quotas
  and never bills. Do not add paid services without a new decision.
- The live bot still runs the previous version, kept in another repository. Moving it needs
  an explicit go-ahead from the user. Until then keep working the import from its spreadsheet and
  the buttons of its open admin cards (`tests/imported-cards.test.ts`).
- Try risky changes on staging first (`docs/cloudflare-staging.md`). Never point it at the
  production bot, spreadsheet or account.

## Protect `main`

- Never commit directly on `main`.
- Never push directly to `main`, even when GitHub allows it.
- Never force-push or rewrite `main` history.
- Never open a production pull request to `main` from any branch except `develop`.
- Create a dedicated branch for every change and merge it into `develop` through a pull request.
- Treat these rules as mandatory because GitHub may not enforce them.
- This repository is public. Never put credentials, personal data, real Telegram,
  Cloudflare or spreadsheet IDs, staging names or local paths in code, documents, commits
  or pull requests. Commit with a GitHub noreply address.

## Tools, always at their latest version

Take them from the official source every time; keep no copy and pin no version in this repository.

- [OpenSpec](https://github.com/Fission-AI/OpenSpec) for the plan of every change that alters what the
  bot does. Where its instructions say `openspec`, run `npm run -s openspec --`, which calls the latest
  version. Refresh the instructions with `npm run -s openspec -- update`, also when Windows checked out the
  links in `.claude/skills` as text files, and read the diff before committing it.
- [ponytail](https://github.com/DietrichGebert/ponytail) for how to write code; the smallest complete change.
- [security-audit-skill](https://github.com/cloudflare/security-audit-skill) for the reviews below.

## Feature workflow

1. Start from an up-to-date `develop` with a clean working tree.
2. Create a branch named `agent/<short-description>`.
3. Make only the scoped changes and preserve unrelated user work.
4. Run `npm run check`. Ordinary development and test validation must not
   require credentials or a cloud account.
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
- The deployment commands insert the build number and the release day in the published code; never
  write them in a file.

## Security review

- Every feature needs a security review of its changes and of the code they touch before
  it is published.
- A full audit with the security-audit skill is required for
  every major version, when access, webhook or user data handling changes, and at least
  every six months.
- Nothing is published with serious security problems still open.

## Production release process

A release is a reviewed pull request from `develop` into `main`. The merge alone does not
deploy anything: GitHub Actions only runs the checks. `npm run deploy:production` publishes and
`npm run switch:production` moves Telegram; see `docs/cloudflare-production.md`. Each of them needs
the user's explicit authorization.

1. Confirm `develop` contains exactly the changes intended for the release and that the
   security review above is done.
2. On `develop`, through a pull request, replace `non rilasciata` with the release date in
   `CHANGELOG.md` and set the same `fallbackReleaseDate` in `src/domain/app-version.ts`.
3. Open a release pull request with base `main` and head `develop`.
4. Wait for `Release policy` and `Quality checks` to pass.
5. Merge the release pull request; do not bypass or cancel checks.
6. After the user's go-ahead publish the released `main` commit with
   `npm run deploy:production`.
7. Verify the Worker, the Telegram webhook status, the `/credits` version and any user-visible
   behavior changed by the release.
8. Tag the released `main` commit as `vX.Y.Z`, run `npm run sbom` on it and attach the file to the
   GitHub release of that tag.

Credentials stay in ignored files or in the secrets of the Worker; never commit them or print
their values in logs.

## Rollback

- Land the revert in `develop`, then release it through a new `develop` to `main`
  pull request using the same validation process.
- Do not reset, force-push, or rewrite `main` to undo a release.
- Publish the reverted version and repeat the production verification steps. The database is
  separate from the code; `database:cloudflare -- restore` brings back its data of the last 30 days.
