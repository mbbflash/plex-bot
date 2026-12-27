# Production on Cloudflare

How to publish the production bot and point Telegram to it. The
[staging guide](cloudflare-staging.md) explains how the bot works, its database commands,
the alerts and the backups; this page covers only what differs.

|               | Staging                       | Production                        |
| ------------- | ----------------------------- | --------------------------------- |
| Values        | `.env.staging`                | `.env.production`                 |
| Configuration | `infra/wrangler.jsonc`        | `infra/wrangler.production.jsonc` |
| Worker        | `plex-bot-staging`            | `plex-bot-production`             |
| Publish       | `npm run deploy:cloudflare`   | `npm run deploy:production`       |
| Database      | `npm run database:cloudflare` | `npm run database:production`     |
| Move Telegram | done by the publish command   | `npm run switch:production`       |
| Backup setup  | `npm run backup:setup`        | `npm run backup:setup:production` |
| CPU           | `npm run measure:cloudflare`  | `npm run measure:production`      |

The two Workers have separate databases, both in the European Union. The Workers Free limits are
counted for the whole account, so avoid long staging tests when production is busy.

## Publishing never moves Telegram

`deploy:production` looks at where Telegram sends the updates:

- to this Worker: it updates the bot, renews the webhook secret and checks that it answers;
- anywhere else: it publishes the bot **asleep** and does not touch Telegram.

A bot that is asleep has a `BOT_STANDBY` secret. It refuses every update, sends no message and runs
no background job, so it can share the token with the bot in use. Only the maintenance commands
work.

The command stops when Git has uncommitted changes or when the first version in `CHANGELOG.md` has
no date. Set the same date in `src/domain/app-version.ts`.

## Before moving Telegram

1. Copy `.env.production.example` to `.env.production` and fill it in. Git ignores it.
2. Run `npm ci`, `npx wrangler login`, then `npm run deploy:production`. The bot is asleep.
3. Only to start from existing data: `npm run database:production -- import NAME.backup.json`. See
   "Database" in the staging guide for the encrypted backups.
4. Run `npm run switch:production`. It moves nothing; it checks that the data is in the European
   Union and that the bot is asleep.
5. Optional: `npm run backup:setup:production`, then the steps in "Alerts and backups".

## Moving Telegram

1. If another server answers for this bot, stop it. Telegram keeps the updates it cannot deliver for
   up to 24 hours, but only if that server answers with an error or not at all.
2. Move Telegram: `npm run switch:production -- --now`.

The command repeats the checks, renews the webhook secret, points Telegram to the Worker, wakes the
bot up and registers the commands. If it is interrupted or fails at any step, run it again; until the
bot is awake Telegram keeps the updates.

Afterwards check `/credits`, a request and its message in the admin channel. Within thirty minutes
`npm run database:production -- copy` must succeed.

## Changing the bot token

Change it when the old token may be known to others. Write the new token in `.env.production` and run
`npm run deploy:production`. If the answer is that the bot is asleep, Telegram lost the webhook with
the old token; run `npm run switch:production -- --now`.

## Later updates

Date the version in `CHANGELOG.md` and `src/domain/app-version.ts`, commit, then run
`npm run deploy:production`. If something goes wrong, fix it and publish again; the data can be
restored to any moment of the last 30 days.

If an update fails because the bot is not awake, a switch was left unfinished; repeat
`npm run switch:production -- --now`.
