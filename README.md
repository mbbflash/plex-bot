# plex-bot

A Telegram bot for managing Plex requests. The bot runs locally with Telegram
polling and deploys to AWS Lambda and API Gateway through Serverless Framework.

## Windows 11 setup

### Required software

Install the following tools before cloning the repository:

- [Git for Windows](https://git-scm.com/download/win). Git is also required to
  install the `name-to-imdb` dependency from GitHub.
- [Node.js 20](https://nodejs.org/en/download) and npm. A Windows-compatible
  version manager such as `fnm` or `nvm-windows` is recommended if you work on
  projects that require different Node.js versions.
- Windows Terminal or PowerShell.
- An agentic coding client, such as Codex, and access to this GitHub repository.
- An editor such as Visual Studio Code is optional but useful.

Verify the core tools from PowerShell:

```powershell
git --version
node --version
npm --version
```

The tests and AWS Lambda deployment configuration use Node.js 20.

### Clone and install

```powershell
git clone <repository-url>
cd plex-bot
npm install
Copy-Item .env.example .env
npm test
```

`nodemon` and Serverless Framework v3 are local development dependencies, so no
global npm packages are required. npm scripts automatically use their local
binaries.

### Run locally

```powershell
npm run start
```

This starts `index.js` in development mode with Telegram polling enabled.
Restart-on-change is handled by nodemon.

To start the Node.js inspector as well:

```powershell
npm run debug
```

## Development credentials

A complete local run requires development-only access to the external services
used by the bot:

- A Telegram development bot created through BotFather.
- A Telegram development log channel or chat, with the bot added to it.
- A Google Cloud service account and JSON key.
- A Google Spreadsheet shared with the service account.

Each developer must edit their untracked `.env` file and provide their own
Telegram development values:

```dotenv
TELEGRAM_DEV_BOT_TOKEN=your-botfather-token
TELEGRAM_DEV_LOG_CHANNEL_ID=your-log-channel-id
```

`TELEGRAM_DEV_BOT_TOKEN` is the token issued by BotFather.
`TELEGRAM_DEV_LOG_CHANNEL_ID` is the numeric ID of the channel or chat used for
development logs; add the development bot to that destination. Startup fails
with the missing variable's name if either value is blank or absent.

The real `.env` file and environment-specific variants are ignored by Git. Only
`.env.example`, which contains no credentials, should be committed.

Do not reuse production credentials on a developer machine. Never send secrets
through chat or commit bot tokens, AWS keys, service-account keys, or local
environment files. Provision fresh development credentials through a secure
channel and revoke them when they are no longer needed.

> **Security warning:** production credentials and legacy Google credential files
> remain tracked. Rotate them and move them to AWS Systems Manager Parameter
> Store, AWS Secrets Manager, or another secure store before wider onboarding.

## AWS deployment prerequisites

Deployment is not required for ordinary coding and unit testing. Anyone who does
deploy also needs:

- An AWS account and [AWS CLI v2](https://aws.amazon.com/cli/).
- An AWS profile with the Lambda, API Gateway, CloudFormation, IAM, S3, and
  CloudWatch permissions needed by Serverless Framework.
- Access to the Serverless Dashboard organization declared in `serverless.yml`,
  or an approved replacement for that configuration.

Confirm the intended AWS identity before deploying:

```powershell
aws sts get-caller-identity
npx serverless --version
```

Deploy with the project-local Serverless CLI:

```powershell
npm run deploy
```

Deployment creates or updates cloud resources and can incur AWS charges. Do not
deploy until the Node.js Lambda runtime and credential handling have been
modernized and the target AWS account has been confirmed.

## Common commands

| Command              | Purpose                                              |
| -------------------- | ---------------------------------------------------- |
| `npm run start`      | Run the development bot with automatic restarts      |
| `npm run debug`      | Run the development bot with the Node.js inspector   |
| `npm test`           | Run the unit tests once                              |
| `npm run test:watch` | Run Jest in watch mode                               |
| `npm run deploy`     | Deploy through the local Serverless Framework v3 CLI |

## Quality gates

The project uses ESLint, Prettier, Jest, Husky, and lint-staged. Run every gate
locally with:

```powershell
npm run check
```

The checks enforce a 300-line ceiling for JavaScript files, function length,
cyclomatic complexity, nesting depth, parameter count, statement count, and a
50 KiB limit for text/source files. Other tracked files are limited to 250 KiB;
generated `package-lock.json` is exempt. `index.js` has a narrow legacy override
for its existing large handlers—new code should use the stricter default limits.

Husky runs the file-size check and lint-staged before every commit. Staged
JavaScript is linted, formatted, and tested with Jest's related-test mode. Use
these individual commands while developing:

The coverage threshold starts at the repository's existing 3% baseline. Treat it
as a ratchet: increase it as legacy code gains tests, and do not lower it for new
changes.

| Command                 | Purpose                                                |
| ----------------------- | ------------------------------------------------------ |
| `npm run lint`          | Check correctness and maintainability rules            |
| `npm run lint:fix`      | Apply safe automatic ESLint fixes                      |
| `npm run format`        | Format supported repository files with Prettier        |
| `npm run format:check`  | Check formatting without changing files                |
| `npm test`              | Run all Jest tests once                                |
| `npm run test:watch`    | Run Jest interactively in watch mode                   |
| `npm run test:coverage` | Generate text and LCOV coverage reports                |
| `npm run check:size`    | Check all tracked files against repository size limits |
