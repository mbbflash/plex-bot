# CI/CD setup

> AWS releases and production operations are switched off in this repository: those jobs
> run only when the repository variable `AWS_RELEASE_ENABLED` is `true`. Production is
> moving to Cloudflare, so leave it unset. Everything below about AWS describes the
> previous setup.

The workflow in `.github/workflows/ci-cd.yml` validates pushes to `main` and
`develop`, plus every pull request. Feature pull requests merge into `develop`
without deploying. Production deploys from the push to `main` created when a
pull request from `develop` is merged, then the workflow synchronizes the bot's
Telegram command menu.

## 1. Prepare production credentials

Before the first automated deployment, collect these existing production values:

1. Telegram bot token.
2. Telegram bot metadata returned in the `result` field of the Bot API `getMe` method.
3. Telegram production log channel ID.
4. Complete Google service-account JSON document.

Store credentials only in the protected GitHub `production` environment. Rotate
them if repository access or the GitHub environment is ever broader than intended.
The bot metadata is public configuration and belongs in an environment variable.

## 2. Create the AWS OIDC role

Add `https://token.actions.githubusercontent.com` as an AWS IAM OpenID Connect
provider with audience `sts.amazonaws.com`. Create a deployment role whose trust
policy is restricted to this repository's `production` GitHub environment:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<AWS_ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": [
            "repo:mbbflash@47750135/plex-bot@<REPOSITORY_ID>:environment:production",
            "repo:mbbflash/plex-bot:environment:production"
          ]
        }
      }
    }
  ]
}
```

GitHub gives recent repositories an immutable subject containing the numeric owner
and repository IDs (first value). The second value is the previous format; remove it
once a deployment has succeeded and CloudTrail shows which subject was presented.

Replace `<AWS_ACCOUNT_ID>`, and `<REPOSITORY_ID>` with the `id` returned by
`gh api repos/mbbflash/plex-bot`. Attach a permissions policy that allows the role to
manage this service's CloudFormation stack and its Lambda, API Gateway, IAM,
CloudWatch Logs, DynamoDB, and Serverless deployment-bucket resources. Reuse the policy of
an existing least-privilege Serverless deployment role if one is already
available. Avoid long-lived AWS access keys in GitHub.

## 3. Configure the GitHub environment

In **Repository settings → Environments**, create an environment named exactly
`production`. Add branch protection so only `main` can deploy, and optionally add
required reviewers.

Add these environment variables:

| Variable                 | Value                                           |
| ------------------------ | ----------------------------------------------- |
| `TELEGRAM_BOT_INFO_JSON` | JSON object from the `getMe` result field       |
| `DYNAMODB_TABLE`         | Empty until the migration, then `plex-bot-prod` |

Add these environment secrets:

| Secret                        | Value                              |
| ----------------------------- | ---------------------------------- |
| `AWS_ROLE_ARN`                | ARN of the AWS OIDC role           |
| `GOOGLE_SPREADSHEET_ID`       | ID of the production spreadsheet   |
| `SERVERLESS_ACCESS_KEY`       | Serverless Framework access key    |
| `TELEGRAM_BOT_TOKEN`          | Production bot token               |
| `TELEGRAM_WEBHOOK_SECRET`     | Random webhook secret, see below   |
| `TELEGRAM_LOG_CHANNEL_ID`     | Production log channel/chat ID     |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Complete service-account JSON      |
| `PLEX_BASE_URL`               | Direct HTTPS URL of Matflix        |
| `PLEX_TOKEN`                  | Plex authentication token          |
| `PLEX_SERVER_MACHINE_ID`      | Matflix machine identifier         |
| `PLEX_MOVIE_LIBRARY_IDS`      | Comma-separated movie section IDs  |
| `PLEX_SHOW_LIBRARY_IDS`       | Comma-separated show section IDs   |
| `DONATION_URL`                | Optional donation page for `/dona` |
| `CONTACT_URL`                 | Optional address to write to you   |
| `SECOND_CONTACT_NAME`         | Optional second person, name shown |
| `SECOND_CONTACT_URL`          | Optional second person, address    |

The logs of a public repository are public too, and GitHub hides only the values of secrets;
that is why the role and the spreadsheet ID belong here and not among the variables.

`DONATION_URL` is a secret only to keep the address out of the public repository and
its logs; anyone using the bot can see it. Without it `/dona` is an unknown command and
completion messages do not mention donations. `CONTACT_URL` follows the same rule; without it
messages still name the administrator but give no link.

Paste the complete Google JSON document as the secret value. GitHub supports
multiline secret values; the workflow passes it directly to Serverless.

### Webhook secret

`TELEGRAM_WEBHOOK_SECRET` authenticates every update: Telegram repeats it in the
`X-Telegram-Bot-Api-Secret-Token` header and the Lambda answers 401 without it. It
must contain 32 to 256 characters among `A-Z a-z 0-9 _ -`; generate it with
`openssl rand -hex 32`. The workflow stops before touching production when it is
missing or malformed, and registers it with Telegram right after the deployment.
Updates sent in the few seconds between the two steps are refused and redelivered by
Telegram. To rotate it, replace the secret and release again. A later manual
`setWebhook` call must repeat `secret_token`, otherwise Telegram stops sending it. The
release stops when Telegram points to an address other than the deployed API.

If AWS becomes the production host again, also set a request limit on the stage of the API,
for example 20 calls per second.

## 4. Branch and release model

Create feature branches from `develop` and merge them back into `develop` through
pull requests. These merges are integration checkpoints and never deploy
production.

When `develop` is ready to release, open a pull request with `develop` as the head
and `main` as the base. The `Release policy` check rejects pull requests to `main`
from any other branch or from a fork. Production deploys from the push to `main` created by
merging the release pull request; pull request events and manual workflow runs do
not deploy. This ensures the deployment ref satisfies the `production`
environment's `main`-only branch policy.

Create branch protection rulesets for `develop` and `main` when the repository
plan supports enforcement. Require `Quality checks` for `develop`, and require
both `Release policy` and `Quality checks` for `main`. Until GitHub enforces these
rules, follow the same process manually and never push
directly to `main`.

## 5. Verify the first deployment

Open a feature pull request to `develop` and confirm that **Quality checks**
passes without a production deployment. Then open a release pull request from
`develop` to `main` and confirm that **Release policy** and **Quality checks**
pass. After merging the release pull request, approve the `production` deployment
if reviewers are configured, then verify the **Deploy production** job and the
Lambda/API Gateway stack in `eu-central-1`.

The deployed `bot` Lambda has a twelve-second timeout. `/matflixstatus` reserves
at most eight seconds for Plex discovery and probes, leaving the remaining margin
for Telegram message delivery and handler completion. During release verification,
confirm both the fast final response and the adaptive progress message shown by a
slow check; the latter must be edited in place rather than followed by a second
permanent result message.

If deployment fails before `sls deploy`, check the OIDC role ARN and trust-policy
subject. If Serverless starts but reports authorization errors, update only the
deployment role's permissions needed by the failing AWS operation.
