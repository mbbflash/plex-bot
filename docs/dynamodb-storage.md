# DynamoDB storage

> Fallback since 25 December 2026: production goes to Cloudflare, see `AGENTS.md`.

DynamoDB is the target database of the bot. Google Sheets stays as a live,
read-only copy. The switch is explicit: until `migrate-dynamodb` runs, the bot
keeps using Google Sheets even after this version is released.

## How it works

`src/infrastructure/dynamo-document.ts` exposes DynamoDB through the same small
table interface that the existing stores use with Google Sheets
(`table-document.ts`). Request, season, TV, access and recovery rules therefore
exist once and behave the same with both databases.

There is one table, `plex-bot-prod`. The partition key `table` is the worksheet
name, the sort key `id` is the row identity (`request_id`, `token`, `user_id` and
so on). `position` keeps the row order and `revision` changes at every write, so
two executions cannot overwrite each other. The single-writer rule in
`sheets-writer.md` still applies.

A table is read whole, as it was with Sheets. On 23 December 2026 the 89 requests
took about 60 KB, or 15 read units. This is fine for hundreds of requests; add
targeted reads before the history reaches several thousand rows.

Temporary choices are the only rows the bot deletes: expired ones in the thirty-minute job,
and the oldest of a person who has more than 40. The role of the bot cannot delete requests,
people or notices.

## Cost

The table has 20 read and 20 write units, provisioned, without autoscaling. The
always-free quota is 25 and 25 for the whole account, with 25 GB of storage;
[staging](staging.md) uses the other 5. Above its capacity DynamoDB slows down or
refuses operations and does not bill them. Do not switch to on-demand mode, and do
not create other provisioned tables in the same account.

Point-in-time recovery is off because it is billed. The table is protected from
deletion and survives the removal of the stack.

## Copy on Google Sheets

`sheet-mirror.ts` copies the changed tables after every update and compares
everything in the thirty-minute job. Row N of a worksheet is row N of the table,
so each pass also repairs manual edits. Do not edit the worksheets by hand; the
change is overwritten and never reaches the bot. If Google fails, the bot keeps
working, emits the `MirrorError` metric and retries after at least five minutes.

The copy deletes extra rows, so it first checks who owns the spreadsheet. If the
worksheet has requests and none of them is in the table, nothing is written.

The copy contains Telegram IDs and usernames. Restrict who can open it.

## Migration

1. Give the deployment role the `BotDatabase` permissions and
   `lambda:UpdateFunctionConfiguration` listed in
   `production-release-permissions.json`, then release. This creates the empty
   table and changes nothing else.
2. Set the `DYNAMODB_TABLE` variable to `plex-bot-prod` in the GitHub
   `production` environment.
3. Run the CI/CD workflow from `main` with the `migrate-dynamodb` operation. It
   stops the bot for a little over a minute, copies and compares every table, then
   switches the Lambda. Telegram keeps the updates and delivers them afterwards. A
   failure leaves Google Sheets active, and the operation can be repeated.
4. Run `verify`, send a request and check that it appears in the worksheet.

Until step 3 has run, a new release stops at the preparation step because the
variable and the deployed value disagree.

## Going back

Clear `DYNAMODB_TABLE`, then run `return-to-sheets`. It completes the copy with the
bot stopped and switches back only if the copy is complete. Do this before
releasing a version that does not support DynamoDB.
