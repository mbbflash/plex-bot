import { Bot, GrammyError, type Api } from 'grammy';
import { registerAdminCommands, registerTelegramCommands } from '../src/bot/commands';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { assert, CheckFailure } from './checks';
import type { StagingConfig } from './staging-config';

/** Un bot già collegato altrove potrebbe essere quello live: spostarlo lo spegnerebbe. */
export const assertFreeBot = async (api: Api, isOwn: (url: string) => boolean) => {
  const { url } = await api.getWebhookInfo();
  assert(
    !url || isOwn(url) || process.argv.includes('--take-over-webhook'),
    'This Telegram bot is already connected to another server. If it is certainly the staging bot, repeat with --take-over-webhook'
  );
};

/** Meglio scoprirlo prima di pubblicare: senza canale il bot non può consegnare le richieste. */
export const assertLogChannel = async (api: Api, channel: string, botId: number) => {
  try {
    const { status } = await api.getChatMember(channel, botId);
    assert(status === 'administrator', 'The staging bot is not an administrator of its channel');
  } catch (error) {
    if (error instanceof GrammyError) {
      throw new CheckFailure(
        `Telegram cannot open TELEGRAM_LOG_CHANNEL_ID (${error.description}); add the bot to the channel as an administrator and check that the ID starts with -100`
      );
    }
    throw error;
  }
};

export const verifyUrl = async (url: string, secret: string) => {
  const post = (headers: Record<string, string>) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ update_id: 0 }),
      signal: AbortSignal.timeout(30_000),
    });
  assert((await post({})).status === 401, 'The bot accepts updates without the webhook secret');
  assert((await post({ [webhookSecretHeader]: secret })).ok, 'The bot does not answer');
};

export const connectTelegram = async (bot: Bot, config: StagingConfig, url: string) => {
  await bot.api.setWebhook(url, {
    secret_token: config.webhookSecret,
    // Il bot lavora un aggiornamento alla volta: più consegne insieme aspetterebbero soltanto.
    max_connections: 1,
    allowed_updates: ['message', 'channel_post', 'callback_query'],
  });
  await registerTelegramCommands(bot);
  await registerAdminCommands(bot, config.logChannel);
};

/** Gli errori grezzi di Telegram e di Cloudflare possono contenere token o configurazione. */
export const reportFailure = (error: unknown) => {
  const telegram = error instanceof GrammyError && `Telegram ${error.method}: ${error.description}`;
  const missing = (error as NodeJS.ErrnoException)?.code === 'ENOENT';
  console.error(
    error instanceof CheckFailure
      ? error.message
      : telegram || (missing ? 'Missing .env.staging' : 'Staging deployment failed')
  );
  process.exitCode = 1;
};
