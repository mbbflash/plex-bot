# Continuous integration and releases

The workflow in `.github/workflows/ci-cd.yml` runs `Quality checks` on every pull request and on
pushes to `main`: `npm run check` and, on pull requests, also version and changelog
(`npm run check:version`). It has read-only access to the repository, uses no secrets and never
deploys.

## Branch and release model

`main` is the only permanent branch. Create a branch from it for every change and merge it back
through a pull request. `main` can contain a version not released yet; staging follows `main`,
while production is published only with the maintainer's explicit go-ahead, from a `main` commit
already tried on staging.

Create a ruleset for `main` that requires a pull request and `Quality checks`. Until GitHub
enforces it, follow the same process manually and never push directly to `main`.

Merging does not publish the bot. Staging is published from a computer with
`npm run deploy:cloudflare`, see [the Cloudflare guide](cloudflare-staging.md); production
with `npm run deploy:production`, see [the production guide](cloudflare-production.md).

## Credentials

Nothing has to be stored on GitHub. Deployments read an ignored `.env` file and send the values
to Cloudflare as secrets of the Worker. The logs of a public repository are public too, and
GitHub hides only the values of its own secrets; keep it in mind before adding a job that
handles real data.

`TELEGRAM_WEBHOOK_SECRET` authenticates every update: Telegram repeats it in the
`X-Telegram-Bot-Api-Secret-Token` header and the Worker answers 401 without it. Each deployment
creates a new one and registers it with Telegram. A later manual `setWebhook` call must repeat
`secret_token`, otherwise Telegram stops sending it.
