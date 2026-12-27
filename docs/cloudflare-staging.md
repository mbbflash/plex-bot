# Staging on Cloudflare

Staging runs on Cloudflare Workers Free. Its purpose is to try changes away from
production and to measure how much CPU each operation really uses, because the Free
plan allows 10 ms for each HTTP request.

## How it works

- `src/cloudflare/worker.ts` is the public address. It checks the Telegram secret and
  passes the update on without parsing it. A cron trigger starts the thirty-minute job.
- `src/cloudflare/bot-object.ts` is a single Durable Object that contains the whole
  bot. Cloudflare runs one instance in the world, so the single-writer rule in
  `single-writer.md` holds without locks.
- `src/infrastructure/bot-database.ts` keeps the tables in the SQLite database of that
  object, with the rows cached in memory. A read costs no network call.
- The object belongs to the `eu` jurisdiction, so Cloudflare runs it and stores its data only
  in the European Union. The jurisdiction is part of its identity: changing it, or going
  from a version without it, starts an empty database and leaves the old one behind. Remove
  the Worker first, as explained below, when the old data is not needed.
- One alarm serves all background jobs and runs one of them each time, so every job has its own
  CPU and its own 50 external calls, the Workers Free limit. The jobs are the thirty-second
  recovery, only while it is enabled, the copy on Google Sheets, the read of the Plex library, the
  check of the TV series, the [recap](recap.md) when it is due, the nightly
  [statistics](statistics.md), the [releases and trends](releases-and-trends.md), the checks described in "Alerts and backups" and the nightly backup.
- In the same round the bot looks for the title and the type, film or series, of the requests
  that have none, up to 20 titles for each execution, and saves them. IMDb often refuses calls
  from Cloudflare with a 429; TMDB answers then, when it is configured and on. A title that no
  catalog knows is asked again after 30 days. When nothing is missing this job does not run.
- Every thirty minutes the bot checks on Plex all the followed series and the open requests that
  need it, five series for each execution, one execution after the other. With many series the
  round takes longer, but none has to wait for the next one.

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
  `DONATION_URL`, the contacts and the Google script for backups, as explained in `.env.staging.example`.

Copy `.env.staging.example` to `.env.staging` and fill in `CLOUDFLARE_ACCOUNT_ID`, the bot
token and the channel ID. Git ignores the copy; never commit it.

## Deploy

```powershell
npm ci
npx wrangler login
npx wrangler whoami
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
  If it is certainly the staging bot, run
  `npm run deploy:cloudflare -- --take-over-webhook`.

Emptying an optional value in `.env.staging` does not delete the one already uploaded.
Remove it with `npx wrangler secret delete NAME --name plex-bot-staging`.

When the Google and TMDB values are set, the command also creates the missing worksheets and
checks the TMDB token and logo before publishing.

### The image of `/credits`

Each deployment draws the image from the configured contacts and services, in two versions, with and
without TMDB, and publishes them as static files of the Worker, which are free. Their names come from
their content, so they cannot be guessed; whoever has the address can open them. If something goes
wrong, or Telegram cannot fetch the image, `/credits` is a text with the same links.

Without logos the image shows the names. To add them, put SVG files in `credits/logos/`, which Git
ignores because logos belong to their owners; check their rules first. The file name is the service
name, in lower case and with dashes: `plex.svg`, `imdb.svg`, `telegram.svg`, `grammy.svg`,
`cloudflare.svg`, `claude-code.svg`, `tmdb.svg`. Plex, IMDb and TMDB need a logo that contains the
name. The image with TMDB exists only with the TMDB logo, which its terms require; without it the bot
sends the one in `TMDB_ATTRIBUTION_LOGO_URL` after the text.

`npm run credits:preview` writes the images in `credits/` without publishing; add `-- --production`
for the production values. The services are listed in `src/domain/credits.ts`: change that list, add
the logo and deploy again.

## Database: copy, import and restore

```powershell
npm run database:cloudflare -- status
npm run database:cloudflare -- copy
npm run database:cloudflare -- backup
npm run database:cloudflare -- export NAME.backup.json
npm run database:cloudflare -- import [NAME.backup.json] [--replace]
npm run database:cloudflare -- import NAME.backup.enc.json --key=NAME.backup-key.pem [--replace]
npm run database:cloudflare -- restore 2026-12-31T18:30
npm run database:cloudflare -- rehearse
```

The bot has no permanent maintenance access. Each command signs in with Wrangler, uploads a
random temporary secret, works through `/maintenance` and deletes the secret. If the last
step fails it prints the command to run by hand. Before sending anything it asks Cloudflare for
the address of your Worker and stops if Telegram points elsewhere.

- `status` shows the jurisdiction confirmed by Cloudflare and the number of rows.
- `copy` writes the Google Sheets report now instead of within thirty minutes.
- `backup` sends an encrypted backup to Google Drive now instead of tonight.
- `export` saves the database on the PC. The file contains Telegram IDs and usernames; Git
  ignores the `.backup.json` extension.
- `import` reads a file or, without one, `IMPORT_SPREADSHEET_ID`. It never changes the spreadsheet. It accepts one written by the version before 3.0.0:
  missing worksheets stay empty, missing request IDs are calculated and existing requesters
  are approved. It writes everything or nothing, then compares every cell. It refuses a
  database that already has requests unless `--replace` is present. People already denied or
  excluded in the database stay so, even if the imported data still approves them.
- `restore` goes back to a moment of the last 30 days, in the time zone of the PC. Import and
  restore print an `undo` value; pass it to `restore` to cancel the operation.
  Restoring also brings back old access decisions: `excludeAgainWithUtenti` lists the people who
  were denied or excluded and no longer are.
- `rehearse` is for staging only. It checks the jurisdiction, counts the requests in the Google Sheets report,
  imports the data without the last request, restores the previous point and verifies that the
  request is back.

Do not import the real requests into staging: its channel does not have their messages.

The Google Sheets report has four worksheets; Richieste, Utenti, Problemi and Statistiche. The bot
rewrites them and never touches the others, so the ones of an earlier version can be deleted by hand.
It never writes in a worksheet whose columns were changed; delete that worksheet and deploy again.
Problems imported from a file or a spreadsheet have no date, because the bot does not store one.

## Alerts and backups

Every thirty minutes the bot looks for problems and writes to the admin channel once when one
starts, once a day while it lasts and once when it is solved:

| Problem                                                   | Reported after |
| --------------------------------------------------------- | -------------- |
| A message to a person or to the channel failed five times | at once        |
| Telegram cannot deliver updates to the bot                | about 30 min   |
| The Google Sheets report is not written                   | 2 hours        |
| The Google script does not answer                         | 6 hours        |
| The backup on Google Drive fails                          | 2 days         |
| The usage of the free plan cannot be read                 | 6 hours        |

When Plex is configured the bot also checks every five minutes that it can reach it, with one or
two calls. After two failed checks in a row the channel receives "Plex è offline"; when Plex answers
again it receives "Plex è tornato online" with the duration, and the bot reads the library again.
There is nothing in between. A restart shorter than that goes unnoticed. The bot only sees
that it cannot connect, so a computer that is off or a home line that is down look the same.

These alerts need no configuration. A bot that is completely stopped cannot write, though, and
a backup kept by Cloudflare is lost with the account. A small script in a Google account covers
both: it keeps an encrypted backup for each night, for 30 days, and sends an email when the bot
has been silent for two hours, when no backup arrives for two days, or when the bot has a problem
and cannot write in the channel. It works while Cloudflare is down and costs nothing.

To set it up, once for each bot:

1. Run `npm run backup:setup`. It creates the keys, fills in `WATCHDOG_SECRET` and
   `BACKUP_PUBLIC_KEY` in `.env.staging` and writes two files that Git ignores.
2. Move `staging.backup-key.pem` to a password manager. It is the only key that opens the
   backups: without it they are useless, and next to them on Google Drive it protects nothing.
3. Create a project on [script.google.com](https://script.google.com) with the account that will
   keep the backups and receive the emails. Replace its content with `google-watchdog.local.gs`.
4. Run the `setup` function and authorize it. Google warns that the app is not verified, because
   you are its author. It asks for all of Google Drive, since Google offers no narrower permission
   for this service; the script only touches the folder it creates. A test email must arrive.
5. Choose Deploy, New deployment, Web app; execute as you, with access for anyone. The address
   answers only to messages with the secret. Put it in `WATCHDOG_URL`.
6. Run `npm run deploy:cloudflare`, which stops if the script does not answer, then
   `npm run database:cloudflare -- backup` to send the first backup at once.
7. Delete `google-watchdog.local.gs`, which contains the secret.

The bot encrypts the database before sending it, with a new key each time that only the private
key can open. Neither Google nor who has access to the Worker can read a backup. The emails and the
script never contain names, titles or Telegram IDs.

To check that a backup opens, download it and run
`npm run backup:check -- NAME.backup.enc.json staging.backup-key.pem`; it prints the date and the
number of rows. To put it back, run
`npm run database:cloudflare -- import NAME.backup.enc.json --key=staging.backup-key.pem --replace`.

Changing the script requires Deploy, Manage deployments, Edit, New version, so that the address
stays the same. Before removing a bot delete its triggers, or the script keeps writing that the
bot is silent. To change the secret, replace it in the script and in `.env.staging`, then deploy
both.

## Free plan limits

Workers Free never bills: above a limit Cloudflare refuses the work until the count restarts, at
midnight UTC. With `CLOUDFLARE_ANALYTICS_TOKEN` the bot reads the usage counted by Cloudflare every
five minutes, together with the Plex check, and writes to the admin channel at 50%, at 90% and when
a limit is reached. Each level is told once a day for each limit; when the usage jumps, only the
highest. `/limiti`, written in the admin channel, shows today and yesterday.

| Limit                                    | Free plan       | Above it                   |
| ---------------------------------------- | --------------- | -------------------------- |
| Requests to the public Workers           | 100,000 a day   | Telegram waits and retries |
| Durable Object requests, alarms included | 100,000 a day   | the bot stops              |
| Durable Object duration                  | 13,000 GB-s/day | the bot stops              |
| Rows read                                | 5 million a day | the bot cannot start       |
| Rows written                             | 100,000 a day   | the bot cannot start       |
| Stored data, which never restarts        | 5 GB            | the bot cannot save        |

Checked on 26 December 2026 in the Cloudflare documentation. The values are in
`src/domain/free-limits.ts`.

- The limits belong to the account, so the count includes every Worker in it. Staging and
  production, each with the token, both write to their own channel.
- The data is a few minutes late and may be estimated from a sample. If the usage explodes within
  those minutes, the first message can be the one about the limit reached.
- When the public Worker is refused, the alarms of the bot still run and can tell. When a limit of the
  Durable Object is reached the bot cannot write; the Google script sends its email after two hours.
- If the usage cannot be read for six hours, for example because the token expired, the channel is told.
- Left out: 50 external calls and 10 ms of CPU for each execution, and five cron triggers, which are
  fixed by the code and do not add up; the daily volume of logs, above which logs are only
  dropped; Google and TMDB, whose limits are per minute or far from the use of the bot.

To create the token, in the Cloudflare dashboard open Manage account, Account API tokens, Create
token, Custom token. Give it one permission, Account, Account Analytics, Read, and only this account. Put
it in `.env.staging`, never in a chat or in Git, then deploy: the command stops if it does not work. The
token can read statistics and change nothing. Leave the value empty to do without the check.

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
six minutes, half of them a pause that lets Cloudflare unload the bot, and cancels every test request. It
prints how long each operation takes as seen from the PC, network included, and fails on any error of
the bot. GitHub runs the same trial after every publication, see
[publishing from GitHub](github-publishing.md).

"Ingresso" is the public Worker and the other rows are the Durable Object. They are
separate executions, each with its own limit, so do not add them together. The names of
operations never contain titles, names or Telegram IDs.

Measured on 25 December 2026 with a library of about 3,000 titles: 1-5 ms for ordinary
operations, 3-9 ms after the bot was unloaded, 99 ms for the full read of the Plex library.
That read happens every thirty minutes in the background. A search answers from the last one,
up to a day old, and starts a new one when it is older than forty minutes.

## Two bots in one channel

Another staging bot can share the channel. Each message of this one ends with `Bot: Cloudflare`,
the label chosen by the deployment, and a command written in the channel is answered only by the
bot it names, for example `/verifica_stato@name_of_the_bot`.

## Production

Production uses the same code with its own Worker, database, values and commands. See
[the production guide](cloudflare-production.md).

## Remove

```powershell
npx wrangler delete --name plex-bot-staging
```

This also deletes the staging database.
