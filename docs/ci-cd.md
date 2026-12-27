# Continuous integration and releases

The workflow in `.github/workflows/ci-cd.yml` runs `Quality checks` on every pull request and on
pushes to `main`: `npm run check` and, on pull requests, also version and changelog
(`npm run check:version`). The static checks and the tests run side by side in the same job, because a
second job would spend more time installing the dependencies again than it saves. It has read-only
access to the repository, uses no secrets and never deploys. A separate workflow
[publishes the bots](github-publishing.md).

## Branch and release model

`main` is the only permanent branch. Create a branch from it for every change and merge it back
through a pull request. `main` can contain a version not released yet; staging follows `main`,
while production is published only with the maintainer's explicit go-ahead, from a `main` commit
that passed the automatic trial on staging.

A ruleset requires a pull request and `Quality checks` to change `main`. In a copy of this repository
create the same ruleset; without it, follow the same process manually.

Merging publishes staging once [publishing from GitHub](github-publishing.md) is set up; it never
publishes production. From a computer staging is published with `npm run deploy:cloudflare`, see
[the Cloudflare guide](cloudflare-staging.md), and production with `npm run deploy:production`, see
[the production guide](cloudflare-production.md).

## Credentials

From a computer the deployments read an ignored `.env` file; on GitHub they read the secrets of the
`staging` and `production` environments. Both send the values to Cloudflare as secrets of the Worker.
The logs of a public repository are public too, and GitHub hides only the values of its own secrets;
keep it in mind before changing a job that handles real data.

`TELEGRAM_WEBHOOK_SECRET` authenticates every update: Telegram repeats it in the
`X-Telegram-Bot-Api-Secret-Token` header and the Worker answers 401 without it. Each deployment
creates a new one and registers it with Telegram. A later manual `setWebhook` call must repeat
`secret_token`, otherwise Telegram stops sending it.
