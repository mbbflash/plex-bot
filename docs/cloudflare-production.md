# Production on Cloudflare

How to publish the production bot and move Telegram to it from another server. The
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
counted for the whole account, so avoid long staging tests on the day of the switch.

## Publishing never moves Telegram

`deploy:production` looks at where Telegram sends the updates:

- to this Worker: it updates the bot, renews the webhook secret and checks that it answers;
- anywhere else: it publishes the bot **asleep** and does not touch Telegram.

A bot that is asleep has a `BOT_STANDBY` secret. It refuses every update, sends no message and runs
no background job, so it can share the token with the bot in use. Only the maintenance commands
work.

The command stops when Git has uncommitted changes or when the first version in `CHANGELOG.md` has
no date. Set the same date in `src/domain/app-version.ts`.

## Before the day of the switch

1. Copy `.env.production.example` to `.env.production` and fill it in. Git ignores it.
   `IMPORT_SPREADSHEET_ID` is the spreadsheet of the previous bot, shared with the service account
   as viewer; `GOOGLE_SPREADSHEET_ID` is a new and empty one. They cannot be the same, because the
   live copy would overwrite the data needed to go back.
2. Run `npm ci`, `npx wrangler login`, then `npm run deploy:production`. The bot is asleep.
3. Try the import, as many times as needed. It only reads the spreadsheet.

   ```powershell
   npm run database:production -- import --replace
   npm run database:production -- status
   npm run switch:production
   ```

   The last command moves nothing. It checks that the data is in the European Union, that the bot
   is asleep and that every table equals the spreadsheet. While the previous bot is in use a
   difference is normal, since new requests keep arriving.

4. Optional: `npm run backup:setup:production`, then the steps in "Alerts and backups". Create
   the triggers of the Google script just before the switch, or it reports that the bot is silent.

## The switch

1. Stop the previous bot, including its scheduled jobs, without deleting anything. Telegram keeps
   the updates it cannot deliver for up to 24 hours. A bot stopped this way must answer with an
   error or not at all; if it answers successfully those updates are lost.
2. Import the final data: `npm run database:production -- import --replace`.
3. Run `npm run switch:production` and read the result.
4. Move Telegram: `npm run switch:production -- --now`.

The last command repeats the checks and stops if the spreadsheet changed after the import. Then it
saves the previous address in `.env.production.previous-webhook.json`, which Git ignores, renews
the webhook secret, points Telegram to the Worker, wakes the bot up and registers the commands.
If it is interrupted, run it again; until it finishes Telegram keeps the updates.

`--without-comparison` skips the comparison, for a first installation without a previous bot.

Afterwards check `/credits`, a request, its message in the admin channel and a button under an old
message. Within thirty minutes `npm run database:production -- copy` must succeed.

## Going back

```powershell
npm run switch:production -- --back
```

The new bot goes back to sleep and Telegram uses the saved address again. Then start the previous
bot and its scheduled jobs. Keep in mind that:

- requests and approvals made on the new bot are not in the previous spreadsheet. Save them with
  `npm run database:production -- export NAME.backup.json`;
- if the previous server checks a webhook secret, write it in `PREVIOUS_WEBHOOK_SECRET` first.
  Telegram never reveals the one in use;
- if the token changed, the previous bot also needs the new one.

## Changing the bot token

Change it when the old token may be known to others. Changing it after the switch has been verified
keeps the way back simple; changing it before also guarantees that the previous bot is stopped.

Write the new token in `.env.production` and run `npm run deploy:production`. If the answer is that
the bot is asleep, Telegram lost the webhook with the old token; after the switch, run
`npm run switch:production -- --now --without-comparison`.

## Later updates

Date the version in `CHANGELOG.md` and `src/domain/app-version.ts`, commit, then run
`npm run deploy:production`. Once going back is no longer needed, empty `IMPORT_SPREADSHEET_ID` and
delete `.env.production.previous-webhook.json`. A bot in use refuses to import from a spreadsheet,
which would overwrite newer requests; it accepts only a backup file.

If an update fails because the bot is not awake, a switch was left unfinished; repeat
`npm run switch:production -- --now`.
