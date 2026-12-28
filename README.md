# plex-bot

A Telegram bot, in Italian, for the people you share a Plex server with. They write the title of a
film or a series, the bot checks whether it is already on Plex and, if it is not, passes the request
on to whoever runs the server. When the title is ready, they get a message.

It runs on [Cloudflare Workers Free](docs/cloudflare-staging.md#free-plan-limits), which refuses
requests above its limits instead of billing them, or on your own computer for development.

## What it does

For the people who use the server:

- one question at a time, in a private chat;
- for a series, it tells which released seasons or episodes are missing and can request only those;
- notices about new episodes, a list of one's own requests, and a way to report a title with a problem.

For the people who run it, in a private admin channel:

- each request is a card with buttons to complete, pause or refuse it;
- only [approved people](docs/user-access.md) can use the bot, managed with `/utenti`;
- `/aperte` lists what is still waiting, and a requested film that appears on Plex is proposed for closing;
  one button there finds the [new episodes](docs/releases-and-trends.md#new-episodes-of-the-series-on-plex) of the series on Plex, another its
  [missing sequels and spin-offs](docs/releases-and-trends.md#sequels-and-spin-offs-missing-from-plex);
- `/cerca` and a name list the [films of an actor or a director](docs/releases-and-trends.md#films-of-an-actor-or-a-director), on Plex and missing;
- [viewing statistics](docs/statistics.md), [upcoming releases and popular titles that are
  missing](docs/releases-and-trends.md), and a [monthly recap](docs/recap.md) for a Telegram channel;
- alerts when something stops working and an encrypted nightly backup on Google Drive.

## Try it on your computer

You need [Node.js 24](https://nodejs.org/en/download), Git, a Telegram bot created with
[BotFather](https://t.me/BotFather) only for this, and a private channel where that bot is an
administrator. Plex is optional.

```shell
git clone https://github.com/mbbflash/plex-bot.git
cd plex-bot
npm ci
```

Copy `.env.example` to `.env`, fill in `TELEGRAM_DEV_BOT_TOKEN` and `TELEGRAM_DEV_LOG_CHANNEL_ID`,
then start the bot:

```shell
npm run start
```

Data stays in `bot.local.sqlite`. Git ignores both files; never commit credentials. The scheduled
jobs, and the messages that depend on them, exist only on Cloudflare. The
[development guide](docs/development.md) explains the Plex values and the checks.

## Put your own copy online

1. Follow [the staging guide](docs/cloudflare-staging.md) to publish a test copy with
   `npm run deploy:cloudflare`. It also covers the database, alerts, backups and limits.
2. Follow [the production guide](docs/cloudflare-production.md) for the bot people will use. It needs
   access to a Plex server.

The texts in `src/bot/` name the server and the person who runs it; change them for your copy.

## How it is made

TypeScript with [grammY](https://grammy.dev). The whole bot is a single Cloudflare Durable Object, and
its SQLite storage, kept in the European Union, is the only database. Titles come from IMDb and,
optionally, TMDB. An optional Google spreadsheet receives a report that the bot never reads back.

| To know more about             | Read                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Code, commands and checks      | [Development](docs/development.md)                                                                                 |
| What people see                | [Request flow](docs/simple-request-flow.md)                                                                        |
| Series, episodes and problems  | [Series requests](docs/tv-request-flow.md), in Italian                                                             |
| Data and repeated updates      | [Single writer](docs/single-writer.md)                                                                             |
| Admin cards that did not leave | [Log recovery](docs/request-log-recovery.md) and [its controls](docs/admin-recovery-control.md), partly in Italian |
| Archives, caches and SBOM      | [Maintenance](docs/codebase-maintenance.md), in Italian                                                            |
| Branches and releases          | [CI and releases](docs/ci-cd.md)                                                                                   |
| Expected behaviour             | [Specifications](openspec/specs), mostly in Italian                                                                |
| How to report a vulnerability  | [Security](SECURITY.md)                                                                                            |
| What changed in each version   | [Changelog](CHANGELOG.md), in Italian                                                                              |

Every change starts from `main`, in its own branch, and returns there through a pull request. The
rules for contributing, also for automated agents, are in [AGENTS.md](AGENTS.md).

## Authors and license

First released in 2020 by [@duckyb](https://github.com/duckyb) with
[@mbbflash](https://github.com/mbbflash), and maintained by [@mbbflash](https://github.com/mbbflash)
since 2026. Available under the [MIT License](LICENSE).

This is a personal project, not affiliated with Plex, Telegram, Cloudflare, IMDb or TMDB.
