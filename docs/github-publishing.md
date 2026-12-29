# Publishing from GitHub

`.github/workflows/publish.yml` publishes the two bots with the same commands used from a computer,
which keep working.

|            | Staging                              | Production                                                                 |
| ---------- | ------------------------------------ | -------------------------------------------------------------------------- |
| Starts     | by itself, at every merge in `main`  | by hand, only `mbbflash` and `duckyb`                                      |
| Publishes  | the latest commit of `main`          | the latest commit of `main`, green on staging                              |
| Also needs | `Quality checks` succeeded           | `Quality checks` succeeded and a dated version, as in the production guide |
| Afterwards | a trial of about six minutes         | tag, release and a check of about half an hour                             |
| Values     | secrets of the `staging` environment | secrets of the `production` environment                                    |

The workflow does nothing while the repository is private, because free plans protect the secrets of
an environment only in a public one. Do not store these values as repository secrets: any branch
could read them.

## Publish production

Only the accounts in `PUBLISHERS`, in `scripts/publish-gate.ts`, can start it or run it again, and they
need write access to the repository. After the maintainer's explicit go-ahead for that commit, on the site
or in the GitHub app:

1. Open the commits of `main` and copy the full SHA of the first one.
2. Open Actions, Publish. The run of that commit must be green: it is the one that published staging and tried it.
3. Choose Run workflow, keep the branch `main`, paste the SHA and confirm.
4. Open the new run and wait for it to turn green.

The same from a terminal:

```sh
gh api -X POST repos/OWNER/REPO/actions/workflows/publish.yml/dispatches -f ref=main -f "inputs[commit]=SHA"
```

A run does not repeat the checks: it looks for a green `Quality checks` on the same files, either on the
last commit of the merged pull request or on `main`. After a squash, or a merge of a branch that was not up
to date, staging stops until the checks of `main` are green; then run it again.

The run stops before touching the bot when its checks are not green, when `main` has a newer commit, when
staging was not published from this one or did not pass its trial, or when another account started it or ran it again. After the
run check `/credits` on the bot.

A failed run can be repeated with "Re-run failed jobs" as long as its commit is still the latest of
`main`. Repeat it soon if it stopped after publishing: until then Telegram may be refused, and it keeps
the messages for up to 24 hours. "Published but asleep" means that Telegram points to another server;
see [the production guide](cloudflare-production.md).

## The trial of staging

In the same run, once the published bot has answered well for thirty seconds in a row, GitHub uses the
staging bot like a person would; it searches, asks for a film and a season, cancels both and opens the
lists, 21 operations in all, the last one after three minutes of silence so that Cloudflare unloads the
bot. The film and the series do not exist, so they are never on Plex and the requests are always
created; the trial checks that all four reach the admin channel. Meanwhile it counts the errors in the
logs of Cloudflare. More than ten trials in 24 hours exceed the 40 daily requests of a person and fail.
The summary at the bottom of the run shows the result, with the time and the reason of each failed
operation; the same text is in the log of the run. Any failed operation, any error in the logs and
logs that could not be read turn the run red, and production stays closed. "Re-run failed jobs"
publishes the same commit again and repeats the trial. A newer merge waits for its end.

The bot must work also when the computer with Plex is off. In that case the summary says so and a green
trial is still valid, but the answers of Plex were not tried; if the change is about Plex, turn the
computer on and repeat the run before production. If the trial fails while Plex is off, treat it as
an error of the bot.

## After production

Two more jobs start by themselves, and neither can undo the publication:

- Tag and release creates `vX.Y.Z` on the published commit, with the sections of
  `CHANGELOG.md` written since the last release as notes and the list of the components
  (`npm run sbom`) attached. It is the only job that can write to
  the repository and it has no secrets. A version published again keeps its first tag and release.
- Check production watches the bot for 32 minutes, a full round of the periodic jobs. It counts the
  errors in the logs of Cloudflare and asks Telegram whether it is connected to this Worker and
  could deliver every message. It only reads.

## What still needs a computer

- Plex, and the original `.env` files with the values of the two bots.
- A backup file: exporting, importing or opening one, because the private key is not on GitHub.
- Restoring the database to an earlier moment, and the other `database:cloudflare` commands.
- The first publication of a new Worker, moving Telegram from another server and reading the full reason of
  a deployment refused by Cloudflare; the logs on GitHub show only its number.

A secret can also be changed on the site, from a phone, under Settings, Environments; then publish
again. Update the `.env` file too, or the next upload from the computer brings the old value back.

## The logs are public

GitHub hides only the exact values of its secrets. The workflow therefore drops the normal output,
which contains addresses and the name of the bot, and shows only our own error messages. The summaries
contain results, neutral names of operations and numbers. The logs of Cloudflare are only counted, never
copied. Never print a value in a new step, not even a part of it.

## Set up, once

The two Workers must already exist; the first deployment is done from a computer.

1. In the settings of the repository, under Rules, protect `main`: require a pull request and the
   `Quality checks` status on an up-to-date branch, block force pushes and deletion. Whoever can change `main` can reach the secrets.
2. Under Environments create `staging` and `production`. In both, under Deployment branches and tags,
   choose Selected branches and add only `main`.
   GitHub creates by itself, without any limit, an environment that a run names and does not exist:
   check the limit on both before storing any value.
3. In the Cloudflare dashboard open Manage account, Account API tokens, and create two tokens, one for each
   Worker: scope Specified Workers, only that Worker, role Editor. Store each one in its environment; the
   command asks for it without showing it.

   ```powershell
   gh secret set CLOUDFLARE_API_TOKEN --env staging
   ```

4. After `npm ci`, from the folder with `.env.staging`, upload its values. The command prints only the names
   and skips the empty ones. Repeat it with `production` in place of `staging`, twice in the line.

   ```powershell
   node -e "const {parse}=require('dotenv'),{spawnSync}=require('child_process');for(const [k,v] of Object.entries(parse(require('fs').readFileSync('.env.staging'))))if(v)console.log(k,spawnSync('gh',['secret','set',k,'--env','staging'],{input:v}).status===0?'ok':'FAILED')"
   ```

   Repeat the command when a value changes, or change that secret on the site. To empty an optional one, delete the secret on GitHub and
   on the Worker.

5. Optional: the logos of `/credits`, for each environment. They are stored as one compressed secret,
   up to 48 KB. Without them the image shows the names.

   ```powershell
   tar -czf "$env:TEMP\logos.tgz" -C credits/logos .; [Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:TEMP\logos.tgz")) | gh secret set CREDITS_LOGOS --env staging; Remove-Item "$env:TEMP\logos.tgz"
   ```

6. In the general settings turn on "Automatically delete head branches", so merged branches disappear.
7. Merge a change and check the staging bot before adding the production values. Repeating a run from
   when the repository was private skips it again.

Without its required values a run stops before touching the bot. The secrets are named like the values in
`.env.production.example`, plus `CLOUDFLARE_API_TOKEN` and `CREDITS_LOGOS`.
