## MODIFIED Requirements

### Requirement: Checked deployment

A deployment SHALL verify the bot, its admin channel and the configured external services before changing anything, and SHALL NOT move a Telegram webhook that belongs to another server. With an interactive sign-in it SHALL also verify the signed-in Cloudflare account; with an API token it SHALL act only on the declared account. It SHALL NOT print credentials, message users or create requests.

#### Scenario: Another server owns the webhook

- **WHEN** the Telegram bot already has a webhook on a different address
- **THEN** a staging deployment stops unless the takeover is explicit, and a production deployment publishes the bot asleep

#### Scenario: Token limited to one Worker

- **WHEN** a deployment uses an API token that can edit only its Worker
- **THEN** it completes without reading data of the whole account
