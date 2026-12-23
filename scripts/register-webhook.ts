import { Bot } from 'grammy';
import { registerWebhook } from './webhook-registration';
import { validWebhookSecret } from '../src/domain/webhook-secret';

/**
 * Pipeline: `--check` prima del deploy, senza rete; poi, a Lambda aggiornata, consegna il
 * segreto a Telegram. L'URL già registrato non cambia.
 */
const main = async (): Promise<void> => {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!validWebhookSecret(secret)) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET must be 32-256 characters among A-Z a-z 0-9 _ -');
  }
  if (process.argv.includes('--check')) {
    console.log(JSON.stringify({ webhookSecretValid: true }));
    return;
  }
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    throw new Error('Missing TELEGRAM_BOT_TOKEN.');
  }
  await registerWebhook(new Bot(token).api, secret);
  console.log(JSON.stringify({ webhookSecretRegistered: true }));
};

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Failed to register the webhook.');
  process.exitCode = 1;
});
