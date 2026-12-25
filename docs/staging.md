# Staging on AWS

This is the alternative to [staging on Cloudflare](cloudflare-staging.md), which is
the one in use since 25 December 2026.

Staging is a complete second bot. It has its own Telegram bot, admin channel,
DynamoDB table and, if wanted, spreadsheet. It shares nothing with production, so
requests made there are never seen by production users.

`infra/bot-stack.yml` describes everything it creates and `npm run deploy:staging`
applies it. All names start with `plex-bot-staging`.

## What is needed

- Node 24 and the AWS CLI, signed in to the account that must host staging.
- A Telegram bot reserved for staging. Get its token from BotFather.
- A separate private channel where that bot is an administrator. Its ID starts
  with `-100`.
- `AWS_REGION`, when the account does not use `eu-central-1`. Accounts created with the
  project-based sign-up have one fixed Region, shown in AWS Settings, Project, Overview.
- Optional: a new, empty Google spreadsheet, shared as editor with a service account.
- Optional: the Plex values. Without them the bot works but cannot check Plex.
- Optional: `DONATION_URL`, the page opened by `/dona`. Without it donations stay hidden.
- Optional: `CONTACT_URL`, where people write to you, and a second person with
  `SECOND_CONTACT_NAME` and `SECOND_CONTACT_URL`. Without them messages give no link.

Copy `.env.staging.example` to `.env.staging` and fill it in. Git ignores the copy;
never commit it.

## Deploy

```powershell
npm ci
npm run deploy:staging
```

The same command performs the first installation and every update. It creates a new
webhook secret each time, so none needs to be stored.

The command stops before changing anything when:

- the AWS CLI is signed in to an account other than `AWS_ACCOUNT_ID`;
- the Telegram bot already has a webhook on another server. That could be the live
  bot, and moving its webhook would switch it off. If it is certainly the staging
  bot, run `npm run deploy:staging -- --take-over-webhook`.

If the spreadsheet contains the requests of another bot, preparation stops without
writing the copied rows, and Telegram is not connected.

## Try and measure

After the deployment, `npm run deploy:staging -- --exercise` sends real updates to the bot
as the owner of the channel, who must have opened the bot once, and cancels every test
request. It takes a few minutes: a configuration change unloads the bot before each cold
start, so there is nothing to wait for. Each line shows the time seen from this computer.

`npm run measure:lambda` then reads the last hour of logs and prints CPU, duration and
memory of each operation; add a number of hours after `--` to read more. The bot measures
its own CPU because Lambda does not report it. Cold starts include loading the code.

## Two bots in one channel

This staging and the Cloudflare one can share the channel. Each message ends with
`Bot: Lambda` or `Bot: Cloudflare`, and a command written in the channel is answered only
by the bot it names, for example `/verifica_stato@name_of_the_bot`.

## Cost

The table uses 5 of the 25 always-free read and write units and leaves 20 to
production. A Lambda Function URL replaces API Gateway, which is free only for the
first twelve months. Logs are kept for 14 days and there are no alarms.

New AWS accounts often allow only 10 simultaneous Lambda executions and refuse to
reserve one. In that case the deployment skips the reservation and Telegram sends
one update at a time; the conditional writes of DynamoDB still protect the rows.

## Remove

Staging data is disposable, so removing the stack also deletes its table. Do not
use this template for production without changing the table's `DeletionPolicy`.

```powershell
aws cloudformation delete-stack --stack-name plex-bot-staging --region YOUR_REGION
```

Then revoke the bot token in BotFather, or deploy again to reconnect it.
