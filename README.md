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

The tests are currently known to run on Node.js 20. The deployment configuration
still declares the obsolete `nodejs12.x` AWS Lambda runtime; migrate and validate
that runtime before attempting a new production deployment.

### Clone and install

```powershell
git clone <repository-url>
cd plex-bot
npm install
npx jest --runInBand --watch=false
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

Do not reuse production credentials on a developer machine. Never send secrets
through chat or commit bot tokens, AWS keys, service-account keys, or local
environment files. Provision fresh development credentials through a secure
channel and revoke them when they are no longer needed.

> **Security warning:** this legacy repository contains tracked credential files
> and live-looking tokens. Rotate those credentials and move them to environment
> variables, AWS Systems Manager Parameter Store, or AWS Secrets Manager before
> onboarding another developer.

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

| Command | Purpose |
| --- | --- |
| `npm run start` | Run the development bot with automatic restarts |
| `npm run debug` | Run the development bot with the Node.js inspector |
| `npx jest --runInBand --watch=false` | Run the unit tests once |
| `npm run test` | Run Jest in watch mode |
| `npm run deploy` | Deploy through the local Serverless Framework v3 CLI |
