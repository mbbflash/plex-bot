# plex-bot

A Telegram bot, in Italian, that lets the people you share a Plex server with ask for
films and series. It checks whether a title is already on Plex, sends each request to a
private admin channel, where administrators handle it with buttons, and tells the person
when it is ready.

The bot is a personal project of a few friends, published so that others can read it and
adapt it. It runs locally with Telegram polling; hosted, it runs on Cloudflare Workers
Free or on AWS Lambda. The live bot is moving from AWS to Cloudflare. To run your own you
need a Telegram bot, a private channel, a Google Sheets document for local development
and, optionally, access to a Plex server; no data or credentials are included here.

- [Run it locally](#windows-11-setup); the steps are written for Windows and work on macOS
  and Linux with the equivalent shell commands.
- [Put your own copy online with Cloudflare](docs/cloudflare-staging.md).
- [How the code is organized](#project-structure).
- Most guides in `docs/` and the specifications in `openspec/` are in Italian.

Licensed under the [MIT License](LICENSE).

## Windows 11 setup

### Required software

Install the following tools before cloning the repository:

- [Git for Windows](https://git-scm.com/download/win).
- [Node.js 24](https://nodejs.org/en/download) and npm. A Windows-compatible
  version manager such as `fnm` or `nvm-windows` is recommended if you work on
  projects that require different Node.js versions.
- Windows Terminal or PowerShell.
- An editor such as Visual Studio Code is optional but useful.

Verify the core tools from PowerShell:

```powershell
git --version
node --version
npm --version
```

Development and quality checks use Node.js 24. AWS Lambda uses the `nodejs24.x`
runtime configured in `serverless.yml`.

### Clone and install

```powershell
git clone <repository-url>
cd plex-bot
npm install
Copy-Item .env.example .env
npm test
```

The TypeScript runner and all test tooling are local development dependencies,
so no global npm packages or Serverless authentication are required for ordinary
development. The release command downloads its pinned Serverless Framework v4
CLI on demand.

### Run locally

```powershell
npm run start
```

This starts `src/index.ts` in development mode with Telegram polling enabled.
Restart-on-change is handled by `tsx`.

To start the Node.js inspector as well:

```powershell
npm run debug
```

## Development credentials

A complete local run requires development-only access to the external services
used by the bot:

- A Telegram development bot created through BotFather.
- A Telegram development log channel or chat, with the bot added to it.
- A Google Cloud service account and JSON key.
- A Google Spreadsheet shared with the service account.
- Optionally, dedicated Plex development credentials and server identifiers.

Each developer must edit their untracked `.env` file and provide their own
development values. Store the Google service-account key as compact JSON on one
line; do not point the application at a tracked credential file:

```dotenv
TELEGRAM_DEV_BOT_TOKEN=your-botfather-token
TELEGRAM_DEV_LOG_CHANNEL_ID=your-log-channel-id
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account","client_email":"...","private_key":"..."}
# Optional Plex configuration. BASE_URL is only a static fallback.
PLEX_DEV_BASE_URL=https://plex-development.example.invalid:32400
PLEX_DEV_TOKEN=your-development-only-token
PLEX_DEV_DISCOVERY_TOKEN=your-optional-account-discovery-token
PLEX_DEV_ALLOW_RELAY=false
PLEX_DEV_SERVER_MACHINE_ID=your-development-machine-id
PLEX_DEV_MOVIE_LIBRARY_IDS=1,2
PLEX_DEV_SHOW_LIBRARY_IDS=3,4
```

`TELEGRAM_DEV_BOT_TOKEN` is the token issued by BotFather.
`TELEGRAM_DEV_LOG_CHANNEL_ID` is the numeric ID of the channel or chat used for
development logs; add the development bot to that destination. Startup fails
with the missing variable's name if either value is blank or absent.

When Plex integration is enabled, the token, machine identifier, and both
library ID lists form the required group. The bot uses Plex Resources to resolve
the current secure remote endpoint for that machine identifier, so a public IP
change does not require a new deployment. `PLEX_DEV_DISCOVERY_TOKEN` is optional
and defaults to `PLEX_DEV_TOKEN`; use a separate account-authorized token when
the server token cannot read Resources. `PLEX_DEV_BASE_URL` is an optional
static fallback. Relay is opt-in and remains disabled unless
`PLEX_DEV_ALLOW_RELAY=true`.
The real `.env` file and environment-specific variants are ignored by Git. Only
`.env.example`, which contains no credentials, should be committed.

Do not reuse production credentials on a developer machine. Never send secrets
through chat or commit bot tokens, AWS keys, service-account keys, or local
environment files. Provision fresh development credentials through a secure
channel and revoke them when they are no longer needed.

> Production credentials are loaded from environment variables for deployment.
> This repository is public. Never commit credentials, and rotate the Telegram bot
> token or Google service-account key immediately if one is ever exposed.

Production additionally requires `PLEX_TOKEN`, `PLEX_SERVER_MACHINE_ID`,
`PLEX_MOVIE_LIBRARY_IDS`, and `PLEX_SHOW_LIBRARY_IDS` in the protected GitHub
`production` environment. `PLEX_DISCOVERY_TOKEN` may contain a separate
account-authorized token and defaults to `PLEX_TOKEN`. `PLEX_BASE_URL` is an
optional migration fallback, while the `PLEX_ALLOW_RELAY` repository variable
defaults to false. Obtain identifiers and tokens through authorized, read-only
calls and provision every value securely; never commit real values.

Dynamic discovery requires Plex Media Server to be signed into the expected
account and to publish a secure remote connection through Plex Remote Access.
The bot accepts only remote `https://*.plex.direct` candidates for the configured
machine identifier, verifies that identifier again before reading libraries,
and never selects another server on the account. A successful endpoint is
cached in each Lambda container for five minutes; network, DNS, TLS, timeout, or
server-side failures invalidate it and permit one bounded rediscovery.

The `/matflixstatus` command performs a fresh, lightweight reachability check
from the bot to the configured Matflix server. It does not scan libraries and a
successful result does not guarantee host uptime, streaming availability, or
reachability from an individual user's network. The normal path sends only the
final result. If the check lasts longer than 1.5 seconds, the bot shows a single
temporary verification message and edits it with the result. Endpoint discovery,
the first probe, stale-endpoint invalidation, and at most one rediscovery retry
remain bounded by an eight-second application deadline; one slow endpoint cannot
consume the whole recovery budget.

For rollback, keep `PLEX_BASE_URL` populated through the initial release window.
Revert the feature on `develop`, release through the normal `develop` to `main`
pull request, and the previous version can immediately reuse that static URL.
Do not update or deploy production directly from a workstation.

## Request spreadsheet schema

The first worksheet stores one request per row. Alongside the existing `id`,
`madeby`, `users`, `timestamp`, `chat_id`, `msg_id`, and `status` headers, it must
contain a nullable `season` header. A blank `season` means the whole movie or
series; a numeric value such as `3` means season `S03`. Existing rows remain
valid with an empty cell, and the IMDb link in `id` must never include the
season.

All request operations use `(id, season)` as their logical key. To rebuild an
administrative log message for a season, an administrator of the log channel can post
`/resend tt1234567 S03` in that channel or send it to the bot privately. The legacy
form `/resend tt1234567` selects only a whole-content request and never chooses a
seasonal row implicitly.

## AWS deployment prerequisites

Deployment is not required for ordinary coding and unit testing. Anyone who does
deploy also needs:

- An AWS account and [AWS CLI v2](https://aws.amazon.com/cli/).
- An AWS profile with the Lambda, API Gateway, CloudFormation, IAM, S3, and
  CloudWatch permissions needed by Serverless Framework.
- A Serverless Framework account. Run
  `npx --yes serverless@4.39.0 login` once, or provide a
  `SERVERLESS_ACCESS_KEY` in the deployment environment. Set `SERVERLESS_ORG_NAME` to
  stop the deployment when the key belongs to another organization.

Confirm the intended AWS identity before deploying:

```powershell
aws sts get-caller-identity
npx --yes serverless@4.39.0 --version
```

Deploy with the pinned, release-only Serverless CLI:

```powershell
npm run deploy
```

Deployment creates or updates cloud resources and can incur AWS charges. Do not
use this command for routine releases. Local production deployment is reserved
for explicitly authorized incident recovery after confirming the AWS account.

## Staging

`npm run deploy:cloudflare` creates or updates a separate staging bot, with its own
Telegram bot, database and spreadsheet, on the Cloudflare Free account named in
`.env.staging`. `npm run measure:cloudflare` shows the real CPU time of each
operation. See [the Cloudflare guide](docs/cloudflare-staging.md).

`npm run deploy:staging` does the same on AWS, as an alternative; see
[the AWS staging guide](docs/staging.md). Neither needs Serverless or GitHub Actions.

## CI/CD

GitHub Actions runs `npm run check` on pushes to `main` and `develop`, plus every
pull request. Feature pull requests target `develop` and do not deploy.
Production deploys from the push to `main` created when a release pull request
from `develop` is merged. The deployment uses GitHub's OIDC identity to obtain
short-lived AWS credentials and the protected `production` GitHub environment
for production secrets.

Complete the one-time repository and AWS setup in
[`docs/ci-cd.md`](docs/ci-cd.md). Keep required reviewers enabled on the
`production` environment if deployments should need manual approval.

Before releasing localized request metadata, follow the additive Google Sheet
procedure in
[`docs/request-metadata-sheet-migration.md`](docs/request-metadata-sheet-migration.md).
IMDb metadata enrichment is best effort and uses only the existing `imdbFind`
provider. If lookup is unavailable, request flows and `/richieste` continue with
the canonical Italian IMDb link.

## Common commands

| Command              | Purpose                                               |
| -------------------- | ----------------------------------------------------- |
| `npm run start`      | Run the development bot with automatic restarts       |
| `npm run debug`      | Run the development bot with the Node.js inspector    |
| `npm test`           | Run the unit tests once                               |
| `npm run test:watch` | Run Jest in watch mode                                |
| `npm run typecheck`  | Type-check the TypeScript code without emitting files |
| `npm run deploy`     | Download the pinned Serverless v4 CLI and deploy      |

## Quality gates

The project uses oxlint, Prettier, Jest, Husky, and lint-staged. Run every gate
locally with:

```powershell
npm run check
```

The checks enforce a 300-line ceiling for TypeScript and JavaScript files,
excluding blank lines and comments, plus limits on function length, nesting depth,
nested callbacks and parameter count, and a
50 KiB limit for text/source files. Other tracked files are limited to 250 KiB;
generated `package-lock.json` is exempt. All source files and handlers use the
same strict limits.

## Project structure

```text
src/
├── bot/             Telegram composition, handlers, and message templates
├── config/          Environment selection and runtime configuration
├── domain/          Request state and domain formatting rules
├── infrastructure/  Google Sheets, IMDb, TMDB and Plex adapters
└── index.ts         Thin polling and AWS Lambda entry point
```

Handlers receive Telegram, persistence, and lookup dependencies explicitly. This
keeps transport concerns out of the domain and allows workflows to be tested
without starting a bot or connecting to Google Sheets.

Public modules and non-obvious decisions are documented next to the code. The
comments explain responsibilities and external constraints; names and small
functions carry the straightforward implementation details.

Husky runs the file-size check and lint-staged before every commit. Staged
TypeScript and JavaScript are linted, formatted, and tested with Jest's related-test mode. Use
these individual commands while developing:

Coverage is enforced by `npm run check`, with a 55% line/statement floor, 50%
function floor, and 45% branch floor. Treat these thresholds as a ratchet and do
not lower them for new changes.

| Command                 | Purpose                                                |
| ----------------------- | ------------------------------------------------------ |
| `npm run lint`          | Check correctness and maintainability rules            |
| `npm run lint:fix`      | Apply safe automatic oxlint fixes                      |
| `npm run typecheck`     | Type-check TypeScript without emitting build files     |
| `npm run format`        | Format supported repository files with Prettier        |
| `npm run format:check`  | Check formatting without changing files                |
| `npm test`              | Run all Jest tests once                                |
| `npm run test:watch`    | Run Jest interactively in watch mode                   |
| `npm run test:coverage` | Generate text and LCOV coverage reports                |
| `npm run check:size`    | Check all tracked files against repository size limits |

## Plex copy coverage

Series coverage reconciles all copies in the valid inventory with any newer exact IMDb title matches, deduplicating by library and rating key. Every selected copy must provide its episodes; otherwise the check returns unknown instead of inferring missing episodes from partial data. The inventory TTL still bounds freshness. Movie fast-path details list the copies found by that search and do not promise an exhaustive list.

### Bot version

`/about` shows the application major/minor version, build count and release date as plain text. Local runs use the source fallback (initially 2.1, build 0, 4 October 2026). Production CI checks out full history and generates `app-build.ts` before packaging: the build is `git rev-list --count HEAD` and the release day is calculated in Europe/Rome. Runtime needs neither git nor package.json. Generated deployment metadata is never committed back.

Feature PRs increment the application minor and update its fallback date; CI checks both conventional feature subjects and PR titles against the actual base/head version. Fixes and dependency updates retain the version. See AGENTS.md for the required workflow.

### Storage

DynamoDB is the target database and Google Sheets its live, read-only copy. Without `DYNAMODB_TABLE`, as in local development, the bot uses Google Sheets directly. See [the DynamoDB guide](docs/dynamodb-storage.md) for cost limits, migration and rollback.

### Write consistency

Bot updates and row mutations are serialized, and the production bot function reserves one simultaneous invocation. Callback IDs are stored with row changes so redelivery can be recognized after cold starts and closure. User counts come from distinct persisted membership. This requires a single writer and excludes simultaneous manual edits; it does not provide distributed Sheets transactions. Preparation, offline collision checks, throttling and ambiguous-write limits are documented in [the writer guide](docs/sheets-writer.md).

### User approval

Only people approved by a log channel administrator can use the bot. Administrators approve from the channel card and manage everyone with `/utenti`. Existing requesters are approved at release preparation. See [the user access guide](docs/user-access.md).

With `SIMPLE_FLOW_ENABLED=true` people only write a title and ask with one tap. See [the simple request flow](docs/simple-request-flow.md).

### Recoverable admin logs

Registered requests retain admin delivery state on their Sheets row. Forwarding is confirmed only after canonical association and keyboard activation; failed sends remain visibly pending. The normal thirty-minute schedule uses the same bot writer to recover one due log row, plus one legacy request with notification effects due. Admin-controlled fast recovery uses a separate minute clock that invokes the writer about every thirty seconds. Retries are bounded, and explicit confirmation or resend can restart exhausted log delivery. Seasonal log snapshots survive retries and joins. See [the recovery guide](docs/request-log-recovery.md) for headers, legacy repair, CloudWatch monitoring and rollout.

Completed notification outcomes are archived without deleting their history.
Context cleanup is planned offline and preserves incomplete batches. Read reuse is
limited to a single writer operation; caches have explicit capacity and lifetime.
See [maintenance and archive policies](docs/codebase-maintenance.md), including the
required explicit spreadsheet ID before the next production release.

### Seasonal request intent

Season buttons persist the displayed need before publication. Confirmation rereads Plex and asks for a new choice when the meaning changes; a satisfied need creates no request. Accepted needs and their users survive joins, retries and resend. Different needs require explicit consent for the same open instance. See [the seasonal intent guide](docs/season-request-intent.md) for the `season_contexts` tab, `season_intents` header, expiration, cleanup and rollback.
