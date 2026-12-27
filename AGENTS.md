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
- The live bot runs on Cloudflare since 27 December 2026, from version 3.0.1; there is no way
  back to the previous bot. The import from its spreadsheet is no longer needed. Keep working the
  buttons of its open admin cards (`tests/imported-cards.test.ts`) until a change removes them.
- Try risky changes on staging first (`docs/cloudflare-staging.md`). Never point it at the
  production bot, spreadsheet or account.

## Protect `main`

- Never commit directly on `main`.
- Never push directly to `main`, even when GitHub allows it.
- Never force-push or rewrite `main` history.
- `main` is the only permanent branch. Create a dedicated branch for every change and merge it
  into `main` through a pull request.
- A GitHub ruleset enforces these rules; follow them also where it does not reach.
- This repository is public. Never put credentials, personal data, real Telegram,
  Cloudflare or spreadsheet IDs, staging names or local paths in code, documents, commits
  or pull requests. Commit with a GitHub noreply address.
- Never describe a security problem that is still open in issues, pull requests, commits or branch names;
  `SECURITY.md` says where to report it. Do not add links to private tools or conversations to pull requests.

## Tools, always at their latest version

Take them from the official source every time; keep no copy and pin no version in this repository.

- [OpenSpec](https://github.com/Fission-AI/OpenSpec) for the plan of every change that alters what the
  bot does. Where its instructions say `openspec`, run `npm run -s openspec --`, which calls the latest
  version. Refresh the instructions with `npm run -s openspec -- update`, also when Windows checked out the
  links in `.claude/skills` as text files, and read the diff before committing it.
- [ponytail](https://github.com/DietrichGebert/ponytail) for how to write code; the smallest complete change.
- [security-audit-skill](https://github.com/cloudflare/security-audit-skill) for the reviews below.

## Feature workflow

1. Start from an up-to-date `main` with a clean working tree.
2. Create a branch with a short name that describes the change.
3. Make only the scoped changes and preserve unrelated user work.
4. Run `npm run check`. Ordinary development and test validation must not
   require credentials or a cloud account.
5. Commit the intended files explicitly and push only the feature branch.
6. Open a pull request targeting `main` and wait for `Quality checks` to pass.
7. Merge the pull request into `main`; this must not deploy production.
8. Staging follows `main`: once `docs/github-publishing.md` is set up, GitHub publishes every merge
   there and tries it. Until then, when the change touches the bot, run `npm run deploy:cloudflare` on that commit.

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
- CI compares PR titles and commit subjects with the last released version, and
  `npm run deploy:production` refuses a version that has no date.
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

A release publishes a `main` commit already tried on staging. A merge alone never deploys
production. The `Publish` workflow, started by hand, or `npm run deploy:production` publishes and
`npm run switch:production` moves Telegram; see `docs/github-publishing.md` and
`docs/cloudflare-production.md`. Each of them needs the explicit authorization of the maintainer,
every time.

1. Confirm `main` contains exactly the changes intended for the release and that the
   security review above is done.
2. Through a pull request to `main`, replace `non rilasciata` with the release date in
   `CHANGELOG.md` and set the same `fallbackReleaseDate` in `src/domain/app-version.ts`.
3. Wait for `Quality checks` to pass and merge; do not bypass or cancel checks.
4. Wait for the `Publish` run of that `main` commit to be green; it publishes staging and tries it. If
   its summary says that Plex was off and the release changes something about Plex, repeat it with Plex on.
5. After the maintainer's explicit go-ahead for that commit start the `Publish` workflow with its full
   SHA, or run `npm run deploy:production` on it. If `main` has moved on, ask again.
6. The run also tags the commit as `vX.Y.Z`, creates its GitHub release with the SBOM and checks the bot for
   half an hour; read its summary. From a computer do the same by hand: tag, `npm run sbom`, release and
   the state of the webhook.
7. Verify the `/credits` version and any user-visible behavior changed by the release.

Credentials stay in ignored files, in the secrets of the Worker or in the two GitHub environments;
never commit them or print their values in logs.

## Rollback

- Land the revert in `main` through a pull request, then release it with the same process.
- Do not reset, force-push, or rewrite `main` to undo a release.
- Publish the reverted version and repeat the production verification steps. The database is
  separate from the code; `database:cloudflare -- restore` brings back its data of the last 30 days.
