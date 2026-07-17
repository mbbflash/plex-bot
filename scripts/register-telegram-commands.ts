import { Bot } from 'grammy';
import { registerTelegramCommands, telegramCommands } from '../src/bot/commands';

/** Entry point usato dalla pipeline dopo il deploy per sincronizzare il menu Telegram. */
const main = async (): Promise<void> => {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    throw new Error('Missing TELEGRAM_BOT_TOKEN.');
  }

  await registerTelegramCommands(new Bot(token));
  console.log(`Registered ${telegramCommands.length} Telegram commands.`);
};

void main().catch((error: unknown) => {
  // Manteniamo i log concisi ed evitiamo stack trace con dettagli non necessari in CI.
  console.error(error instanceof Error ? error.message : 'Failed to register Telegram commands.');
  process.exitCode = 1;
});
