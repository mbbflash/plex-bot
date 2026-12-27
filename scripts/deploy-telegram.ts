import { setTimeout as wait } from 'node:timers/promises';
import { Bot, GrammyError, type Api } from 'grammy';
import { registerAdminCommands, registerTelegramCommands } from '../src/bot/commands';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { assert, CheckFailure } from './checks';
import type { DeployConfig } from './deploy-config';

const ATTEMPTS = 60;
const RETRY_MS = 5_000;
/** Trenta secondi di risposte giuste di fila. */
const STEADY = 7;

/**
 * Un sottodominio nuovo e i segreti appena caricati impiegano qualche minuto. Una risposta giusta
 * non basta: per qualche secondo Cloudflare può alternare la versione nuova e quella di prima.
 */
export const waitForWorker = async (
  url: string,
  secret: string,
  expected: Answer = 'awake'
): Promise<void> => {
  let steady = 0;
  /* oxlint-disable no-await-in-loop -- ogni tentativo aspetta quello prima */
  for (let attempt = 1; ; attempt += 1) {
    try {
      await verifyUrl(url, secret, expected);
      steady += 1;
    } catch (error) {
      steady = 0;
      if (attempt >= ATTEMPTS) {
        throw error instanceof CheckFailure
          ? error
          : new CheckFailure(
              'The bot is published but its address does not respond yet; repeat the command in a few minutes'
            );
      }
    }
    if (steady === STEADY) {
      return;
    }
    await wait(RETRY_MS);
  }
  /* oxlint-enable no-await-in-loop */
};

/** Un bot già collegato altrove potrebbe essere quello live: spostarlo lo spegnerebbe. */
export const assertFreeBot = async (api: Api, isOwn: (url: string) => boolean) => {
  const { url } = await api.getWebhookInfo();
  assert(
    !url || isOwn(url) || process.argv.includes('--take-over-webhook'),
    'This Telegram bot is already connected to another server. If it is certainly the staging bot, repeat with --take-over-webhook'
  );
};

/** Meglio scoprirlo prima di pubblicare: senza canale il bot non può consegnare le richieste. */
export const assertLogChannel = async (
  api: Api,
  channel: string,
  botId: number,
  name = 'TELEGRAM_LOG_CHANNEL_ID'
) => {
  try {
    const { status } = await api.getChatMember(channel, botId);
    assert(status === 'administrator', `The bot is not an administrator of ${name}`);
  } catch (error) {
    if (error instanceof GrammyError) {
      throw new CheckFailure(
        `Telegram cannot open ${name} (${error.description}); add the bot to the channel as an administrator and check that the ID starts with -100`
      );
    }
    throw error;
  }
};

export type Answer = 'awake' | 'asleep';

/** Un bot in attesa riconosce Telegram ma rimanda ogni aggiornamento. */
export const verifyUrl = async (url: string, secret: string, expected: Answer = 'awake') => {
  const post = (headers: Record<string, string>) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ update_id: 0 }),
      signal: AbortSignal.timeout(30_000),
    });
  assert((await post({})).status === 401, 'The bot accepts updates without the webhook secret');
  const { status } = await post({ [webhookSecretHeader]: secret });
  assert(status === (expected === 'awake' ? 200 : 503), `The bot is not ${expected} yet`);
};

export const connectWebhook = async (bot: Bot, config: DeployConfig, url: string) => {
  await bot.api.setWebhook(url, {
    secret_token: config.webhookSecret,
    // Il bot lavora un aggiornamento alla volta: più consegne insieme aspetterebbero soltanto.
    max_connections: 1,
    allowed_updates: ['message', 'channel_post', 'callback_query'],
  });
};

export const registerMenus = async (bot: Bot, config: DeployConfig) => {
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
      : telegram || (missing ? 'A required file is missing' : 'The operation failed')
  );
  process.exitCode = 1;
};
