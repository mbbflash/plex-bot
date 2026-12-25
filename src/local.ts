import { config as loadDotenv } from 'dotenv';
import { startPolling } from './bot/create-bot';
import environmentConfig from './config/environment';
import { configuredBot, prepareTables } from './configured-bot';
import { BotDatabase } from './infrastructure/bot-database';
import { localDatabase } from './infrastructure/local-database';

/** File ignorato da Git; cancellarlo fa ripartire il bot di sviluppo da zero. */
const LOCAL_FILE = 'bot.local.sqlite';

/** Avvio sul proprio computer: Telegram in polling e database in un file, senza Cloudflare. */
const main = async (): Promise<void> => {
  loadDotenv();
  const environment = environmentConfig.development();
  const database = new BotDatabase(localDatabase(LOCAL_FILE));
  await prepareTables(database);
  await startPolling(configuredBot(environment, database), environment.logChannel);
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'The local bot stopped.');
  process.exitCode = 1;
});
