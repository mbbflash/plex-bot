import { Bot } from 'grammy';
import {
  registerAdminCommands,
  registerTelegramCommands,
  telegramCommands,
} from '../src/bot/commands';

/** Entry point usato dalla pipeline dopo il deploy per sincronizzare il menu Telegram. */
const main = async (): Promise<void> => {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    throw new Error('Missing TELEGRAM_BOT_TOKEN.');
  }

  const bot = new Bot(token);
  await registerTelegramCommands(bot);
  const adminChat = process.env.TELEGRAM_LOG_CHANNEL_ID?.trim();
  if (!adminChat) {
    throw new Error('Missing admin chat for command registration');
  }
  const scope = await registerAdminCommands(bot, adminChat);
  const webhook = await bot.api.getWebhookInfo();
  const requiredUpdates = ['channel_post', 'callback_query'] as const;
  if (
    webhook.url &&
    webhook.allowed_updates &&
    requiredUpdates.some((update) => !webhook.allowed_updates!.includes(update))
  ) {
    await bot.api.setWebhook(webhook.url, {
      allowed_updates: [...new Set([...webhook.allowed_updates, ...requiredUpdates])],
      max_connections: webhook.max_connections,
    });
  }
  console.log(JSON.stringify({ adminCommands: scope }));
  console.log(`Registered ${telegramCommands.length} Telegram commands.`);
};

void main().catch((error: unknown) => {
  // Manteniamo i log concisi ed evitiamo stack trace con dettagli non necessari in CI.
  console.error(error instanceof Error ? error.message : 'Failed to register Telegram commands.');
  process.exitCode = 1;
});
