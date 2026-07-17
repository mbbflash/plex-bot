import { Bot } from 'grammy';
import { registerTelegramCommands, telegramCommands } from '../src/bot/commands';

const main = async (): Promise<void> => {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    throw new Error('Missing TELEGRAM_BOT_TOKEN.');
  }

  await registerTelegramCommands(new Bot(token));
  console.log(`Registered ${telegramCommands.length} Telegram commands.`);
};

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Failed to register Telegram commands.');
  process.exitCode = 1;
});
