# Continuous integration and releases

The workflow in `.github/workflows/ci-cd.yml` runs two checks. It has read-only access to the
repository, uses no secrets and never deploys.

| Check          | When                                               | What it verifies                                                                            |
| -------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Quality checks | Pushes to `main` and `develop`, every pull request | `npm run check`; on pull requests also version and changelog (`npm run check:version`)      |
| Release policy | Pull requests to `main`                            | The source is `develop` of this repository, not another branch or the same branch of a fork |

## Branch and release model

Create feature branches from `develop` and merge them back into `develop` through pull
requests. When `develop` is ready to release, open a pull request with `develop` as the head
and `main` as the base.

Create rulesets for `develop` and `main`. Require `Quality checks` for `develop`, and both
`Release policy` and `Quality checks` for `main`. Until GitHub enforces these rules, follow the
same process manually and never push directly to `main`.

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
