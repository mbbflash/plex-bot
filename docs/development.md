# Development

How to work on the code. The [README](../README.md) explains how to start the bot the first time.

## Commands

| Command                   | Purpose                                                 |
| ------------------------- | ------------------------------------------------------- |
| `npm run start`           | Run the development bot and restart it on every change  |
| `npm run debug`           | The same, with the Node.js inspector                    |
| `npm run check`           | Every check below, as in CI                             |
| `npm test`                | Run all the tests once                                  |
| `npm run test:watch`      | Run the tests again while you work                      |
| `npm run test:coverage`   | Run the tests with the coverage report                  |
| `npm run typecheck`       | Check the types without writing files                   |
| `npm run lint`            | Check correctness and maintainability; `lint:fix` fixes |
| `npm run format`          | Format with Prettier; `format:check` only checks        |
| `npm run check:size`      | Check the size of the files                             |
| `npm run credits:preview` | Draw the images of `/credits` without publishing        |

The checks need no credentials and no cloud account. The commands that publish are in
[the staging guide](cloudflare-staging.md) and [the production guide](cloudflare-production.md).

`npm run start` receives messages with Telegram polling and keeps its data in `bot.local.sqlite`;
delete the file to start again from an empty bot.

## Checks

- At most 300 lines for each TypeScript or JavaScript file, without blanks and comments, and limits on
  function length, nesting and parameters; they are in `.oxlintrc.json`.
- At most 50 KiB for a text file and 250 KiB for any other; `package-lock.json` is exempt.
- Coverage of at least 55% of lines and statements, 50% of functions and 45% of branches. Raise these
  numbers when possible, never lower them.

Before each commit Husky checks the file sizes, then lints, formats and tests what is staged.

## Structure

```text
src/
├── bot/               Telegram messages, buttons and handlers
├── cloudflare/        Public Worker, Durable Object, alarms, alerts and backups
├── config/            Environment variables, read and validated
├── domain/            Rules that know nothing about Telegram or the services
├── infrastructure/    SQLite, Google Sheets report, IMDb, TMDB and Plex
├── configured-bot.ts  The same bot for both entry points
└── local.ts           Entry point on a computer, with polling
```

Handlers receive Telegram, storage and catalogues as parameters, so tests run without starting a bot
or calling a service. Comments explain responsibilities and external constraints, not what the code
already says.

A request is one row of the `requests` table, identified by its IMDb link and its season. An empty
season means the whole film or series.

## Connecting Plex

Plex is optional on a computer and in staging, required in production. These are the development
names; the published bot reads the same ones without `DEV_`.

| Value                                                        | Meaning                                                                                 |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `PLEX_DEV_TOKEN`                                             | Token used to read the server                                                           |
| `PLEX_DEV_SERVER_MACHINE_ID`                                 | Identifier of the only server the bot may use                                           |
| `PLEX_DEV_MOVIE_LIBRARY_IDS` and `PLEX_DEV_SHOW_LIBRARY_IDS` | Numbers of the libraries, separated by commas                                           |
| `PLEX_DEV_DISCOVERY_TOKEN`                                   | Optional, when the first token cannot read the account's resources                      |
| `PLEX_DEV_BASE_URL`                                          | Optional fixed address, used when discovery finds none; HTTPS, or HTTP on this computer |
| `PLEX_DEV_ALLOW_RELAY`                                       | `true` also accepts the slower Plex relay; off by default                               |

The first three rows go together; with only some of them the bot does not start. Use credentials made
for development, never those of production.

The bot asks Plex for the current address of the server, so a new public IP needs no deployment. The
server must be signed in to its account with Remote Access active. Only `https://*.plex.direct`
addresses of that machine are accepted. The address is remembered for five minutes and looked up again
after a connection error.

Copies of a series in several libraries are read together. If one of them cannot be read the bot says
that it does not know, instead of reporting episodes as missing. The library is read again every
thirty minutes in the background; a search uses the last reading, never older than a day, together
with a live search by title.

## Rebuilding an admin card

An administrator of the log channel writes `/resend tt1234567 S03` in the channel, or to the bot in
private, to send the card of that season again. Without the season the command looks only for a request
of the whole title. See [log recovery](request-log-recovery.md).

## Version

Administrators see version, build and release date at the end of `/credits`. The deployment commands
write the last two in the published code, from the number of commits and the Italian date; on a computer
the build is 0. How to choose the number and write the changelog is in [AGENTS.md](../AGENTS.md).
