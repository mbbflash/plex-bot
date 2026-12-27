# plex-bot

A Telegram bot, in Italian, that lets the people you share a Plex server with ask for
films and series. It checks whether a title is already on Plex, sends each request to a
private admin channel, where administrators handle it with buttons, and tells the person
when it is ready.

The bot is a personal project of a few friends, published so that others can read it and
adapt it. It runs locally with Telegram polling and online on Cloudflare Workers Free, with
its own SQLite database. To run your own you need a Telegram bot, a private channel and,
optionally, access to a Plex server; no data or credentials are included here.

- [Run it locally](#windows-11-setup); the steps are written for Windows and work on macOS
  and Linux with the equivalent shell commands.
- [Put your own copy online with Cloudflare](docs/cloudflare-staging.md).
- [How the code is organized](#project-structure).
- [What changed in each version](CHANGELOG.md), in Italian.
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

Development and quality checks use Node.js 24.

### Clone and install

```powershell
git clone <repository-url>
cd plex-bot
npm install
Copy-Item .env.example .env
npm test
```

The TypeScript runner, all test tooling and Wrangler are local development dependencies,
so no global npm packages or cloud accounts are required for ordinary development.

### Run locally

```powershell
npm run start
```

This starts `src/local.ts` in development mode with Telegram polling enabled. Data stays in
`bot.local.sqlite`, which Git ignores; delete it to start again from an empty bot.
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
- Optionally, dedicated Plex development credentials and server identifiers.

Each developer must edit their untracked `.env` file and provide their own
development values:

```dotenv
TELEGRAM_DEV_BOT_TOKEN=your-botfather-token
TELEGRAM_DEV_LOG_CHANNEL_ID=your-log-channel-id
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
through chat or commit bot tokens, Cloudflare tokens, service-account keys, or local
environment files. Provision fresh development credentials through a secure
channel and revoke them when they are no longer needed.

> Production credentials are loaded from environment variables for deployment.
> This repository is public. Never commit credentials, and rotate the Telegram bot
> token or Google service-account key immediately if one is ever exposed.

The hosted bot reads the same Plex values without `DEV_` in their names, as listed in
`.env.staging.example`. Obtain identifiers and tokens through authorized, read-only
calls and provision every value securely; never commit real values.

Dynamic discovery requires Plex Media Server to be signed into the expected
account and to publish a secure remote connection through Plex Remote Access.
The bot accepts only remote `https://*.plex.direct` candidates for the configured
machine identifier, verifies that identifier again before reading libraries,
and never selects another server on the account. A successful endpoint is
cached in memory for five minutes; network, DNS, TLS, timeout, or
server-side failures invalidate it and permit one bounded rediscovery.

The `/matflixstatus` command, no longer in the Telegram menu, performs a fresh, lightweight reachability check
from the bot to the configured Matflix server. It does not scan libraries and a
successful result does not guarantee host uptime, streaming availability, or
reachability from an individual user's network. The normal path sends only the
final result. If the check lasts longer than 1.5 seconds, the bot shows a single
temporary verification message and edits it with the result. Endpoint discovery,
the first probe, stale-endpoint invalidation, and at most one rediscovery retry
remain bounded by an eight-second application deadline; one slow endpoint cannot
consume the whole recovery budget.

## Requests

Each request is one row of the `requests` table. An empty `season` means the whole movie or
series; a value such as `3` means season `S03`. The IMDb link in `id` never includes the
season, so the logical key is `(id, season)`.

To rebuild an administrative log message for a season, an administrator of the log channel
can post `/resend tt1234567 S03` in that channel or send it to the bot privately. The legacy
form `/resend tt1234567` selects only a whole-content request and never chooses a
seasonal row implicitly.

## Staging

`npm run deploy:cloudflare` creates or updates a separate staging bot, with its own
Telegram bot, database and spreadsheet, on the Cloudflare Free account named in
`.env.staging`. `npm run measure:cloudflare` shows the real CPU time of each
operation. See [the Cloudflare guide](docs/cloudflare-staging.md).

## Production

`npm run deploy:production` publishes the production bot with the values in `.env.production`.
Until `npm run switch:production -- --now` moves Telegram to it, the bot stays asleep. The order of
the steps and the way back are in [the production guide](docs/cloudflare-production.md).

## Continuous integration

GitHub Actions runs `npm run check` on pushes to `main` and `develop`, plus every
pull request. It never deploys and holds no credentials. See [`docs/ci-cd.md`](docs/ci-cd.md)
for the branch and release model.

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
├── cloudflare/      Public Worker, Durable Object, alarms, alerts and backups
├── config/          Environment selection and runtime configuration
├── domain/          Request state and domain formatting rules
├── infrastructure/  SQLite, Google Sheets report, IMDb, TMDB and Plex adapters
├── configured-bot.ts  The same bot for both entry points
└── local.ts         Local entry point with Telegram polling
```

Handlers receive Telegram, persistence, and lookup dependencies explicitly. This
keeps transport concerns out of the domain and allows workflows to be tested
without starting a bot or connecting to external services.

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

Series coverage reconciles all copies in the valid inventory with any newer exact IMDb title matches, deduplicating by library and rating key. Every selected copy must provide its episodes; otherwise the check returns unknown instead of inferring missing episodes from partial data. The inventory is read again in the background every thirty minutes; searches answer from the last one, never older than a day, together with a live search by title. Movie fast-path details list the copies found by that search and do not promise an exhaustive list.

### Bot version

At the end of `/credits`, administrators of the log channel find the three-part application version, build count and release date. The deployment commands insert the last two in the published code: the build is `git rev-list --count HEAD` and the release day is calculated in Europe/Rome. No file changes. Locally the bot shows build 0 and the date in the source. Runtime needs neither git nor package.json.

Every feature and fix adds an entry to [CHANGELOG.md](CHANGELOG.md), whose first section holds the version being prepared; CI checks that its number suits the changes since the last release. See AGENTS.md for the rules.

### Storage

The only database is the SQLite storage of the Cloudflare Durable Object, limited to the
European Union. Google Sheets, when configured, is a report for whoever runs the bot, with
requests, users, problems and statistics: the bot overwrites it and never takes data from it. The `database:cloudflare` command imports the
spreadsheet of an earlier version, exports, restores and verifies. See
[the Cloudflare guide](docs/cloudflare-staging.md).

### Write consistency

The bot is a single Durable Object: Cloudflare runs one instance, and bot updates and row
mutations are serialized inside it. Callback IDs are stored with row changes, so an update
that Telegram delivers again is recognized after restarts and after the request is closed.
User counts come from distinct persisted membership. See
[the single-writer guide](docs/single-writer.md).

### User approval

Only people approved by a log channel administrator can use the bot. Administrators approve from the channel card and manage everyone with `/utenti`. Existing requesters are approved when their data is imported. See [the user access guide](docs/user-access.md).

With `SIMPLE_FLOW_ENABLED=true` people write a title and answer one question at a time. See [the simple request flow](docs/simple-request-flow.md).

With `RECAP_CHANNEL_ID` administrators can publish in a channel what is new on Plex, once a month or with `/recap`, always after a preview. See [the recap guide](docs/recap.md).

`/aperte` in the admin channel lists what waits for the admins, with a link to every card. When a requested
film shows up in the Plex library, read every 30 minutes, the bot proposes once to close the request and
tell who is waiting; it never closes a request by itself. "Non ancora" leaves the request open.

`/statistiche` in the admin channel shows who watches Plex, how much and what. See [the statistics guide](docs/statistics.md).

Every Sunday the admin channel receives the series coming out in the next seven days, and once a month the popular titles missing from Plex. See [the releases and trends guide](docs/releases-and-trends.md).

### Recoverable admin logs

Registered requests retain admin delivery state on their own row. Forwarding is confirmed only after canonical association and keyboard activation; failed sends remain visibly pending. The normal thirty-minute schedule uses the same bot writer to recover one due log row, plus one legacy request with notification effects due. Admin-controlled fast recovery wakes the same writer about every thirty seconds. Retries are bounded, and explicit confirmation or resend can restart exhausted log delivery. Seasonal log snapshots survive retries and joins. See [the recovery guide](docs/request-log-recovery.md) for legacy repair and monitoring.

Completed notification outcomes are archived without deleting their history.
Expired choices are removed automatically, never the incomplete batches. Caches have
explicit capacity and lifetime. See
[maintenance and archive policies](docs/codebase-maintenance.md).

### Seasonal request intent

Season buttons persist the displayed need before publication. Confirmation rereads Plex and asks for a new choice when the meaning changes; a satisfied need creates no request. Accepted needs and their users survive joins, retries and resend. Different needs require explicit consent for the same open instance. See [the seasonal intent guide](docs/season-request-intent.md) for storage, expiration and cleanup.
