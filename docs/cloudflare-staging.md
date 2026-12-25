# Staging on Cloudflare

Staging runs on Cloudflare Workers Free. Its purpose is to try changes away from
production and to measure how much CPU each operation really uses, because the Free
plan allows 10 ms for each HTTP request. Users see the same bot as on AWS.

## How it works

- `src/cloudflare/worker.ts` is the public address. It checks the Telegram secret and
  passes the update on without parsing it. A cron trigger starts the thirty-minute job.
- `src/cloudflare/bot-object.ts` is a single Durable Object that contains the whole
  bot. Cloudflare runs one instance in the world, so the single-writer rule in
  `sheets-writer.md` holds without locks.
- `src/infrastructure/sql-document.ts` keeps the tables in the SQLite database of that
  object, with the rows cached in memory. A read costs no network call.
- One alarm serves two jobs: the thirty-second recovery, only while it is enabled, and
  the copy on Google Sheets. The copy runs in its own execution, so it does not consume
  the CPU of the person using the bot.

The 10 ms limit of Workers Free applies to the public Worker, which uses 0-2 ms. It does
not stop the Durable Object. On 25 December 2026 a test on a Free account ran 74 calls of
up to 275 ms of CPU in a Durable Object without interruptions, while the same work in a
plain Worker was soon refused with `exceededCpu`. Cloudflare documents 30 seconds for
Durable Objects. Keep heavy work out of `worker.ts`.

## What is needed

- Node 24 and Git.
- A Cloudflare account on the Free plan that hosts nothing else important. Check the
  plan in the dashboard under Workers & Pages, Plans; the command cannot read it.
- A Telegram bot reserved for staging, and a private channel where it is an administrator.
- Optional: a new, empty Google spreadsheet, the Plex values, the TMDB values and
  `DONATION_URL`, as explained in `.env.staging.example`.
- `SIMPLE_FLOW_ENABLED=true` tries the simplified request flow; `false` keeps the previous
  one, so the two can be compared on the same bot.

Copy `.env.staging.example` to `.env.staging` and fill in `CLOUDFLARE_ACCOUNT_ID`, the bot
token and the channel ID. Git ignores the copy; never commit it.

## Deploy

```powershell
npm ci
npx wrangler@4.177.0 login
npx wrangler@4.177.0 whoami
npm run deploy:cloudflare
```

`whoami` must list the account that has to host staging. The first deployment of an
account asks for a `workers.dev` subdomain, or picks one from the package name when the
terminal is not interactive. The same command performs every update and
creates a new webhook secret each time.

The command stops before changing anything when:

- Wrangler is signed in to accounts that do not include `CLOUDFLARE_ACCOUNT_ID`;
- the bot is not an administrator of the channel, or the channel ID is wrong;
- the Telegram bot already has a webhook on another server, which could be the live bot.
  If it is certainly the staging bot, including one moved from the AWS staging, run
  `npm run deploy:cloudflare -- --take-over-webhook`.

Emptying an optional value in `.env.staging` does not delete the one already uploaded.
Remove it with `npx wrangler@4.177.0 secret delete NAME --name plex-bot-staging`.

## Measure the CPU

```powershell
npm run measure:cloudflare
```

Leave it running and use the bot. Each line is one execution with its CPU time; `Ctrl+C`
prints a table with count, median, maximum, executions above 10 ms and executions
stopped by Cloudflare. "A freddo" marks the first execution after the bot was unloaded
from memory. To measure one, leave the bot unused for several minutes.

To avoid doing it by hand, keep the measurement running and, in a second window, start
`npm run deploy:cloudflare -- --exercise`. After the deployment it sends real updates to
the bot as the owner of the channel, who must have opened the bot once. It takes about
25 minutes, mostly pauses that let Cloudflare unload the bot, and cancels every test request. It
also prints how long each operation takes as seen from the PC, network included.

"Ingresso" is the public Worker and the other rows are the Durable Object. They are
separate executions, each with its own limit, so do not add them together. The names of
operations never contain titles, names or Telegram IDs.

Measured on 25 December 2026 with a library of about 3,000 titles: 1-5 ms for ordinary
operations, 3-9 ms after the bot was unloaded, 99 ms for the full read of the Plex library.
That read happens at most every ten minutes, when a series is searched.

## Two bots in one channel

The AWS staging can share the channel; see [staging on AWS](staging.md#two-bots-in-one-channel).

## Remove

```powershell
npx wrangler@4.177.0 delete --name plex-bot-staging
```

This also deletes the staging database.
