import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parse } from 'dotenv';
import { Bot } from 'grammy';
import { CheckFailure } from './aws-cli';
import { deployedUrl, deployWorker, signedInAccount } from './cloudflare-cli';
import { isStagingWorker, stagingConfig, workerSecrets } from './staging-config';
import { checkGoogle, checkTmdb, checkWatchdog } from './staging-services';
import { exercise } from './staging-exercise';
import {
  assertFreeBot,
  assertLogChannel,
  connectTelegram,
  reportFailure,
  verifyUrl,
} from './staging-telegram';

const ATTEMPTS = 60;
const RETRY_MS = 5_000;

/** Un sottodominio nuovo e i segreti appena caricati impiegano qualche minuto. */
const waitForWorker = async (url: string, secret: string, attempt = 1): Promise<void> => {
  try {
    await verifyUrl(url, secret);
  } catch (error) {
    if (attempt === ATTEMPTS) {
      throw error instanceof CheckFailure
        ? error
        : new CheckFailure(
            'The bot is published but its address does not respond yet; repeat the command in a few minutes'
          );
    }
    await wait(RETRY_MS);
    await waitForWorker(url, secret, attempt + 1);
  }
};

const deploy = (accountId: string, secrets: Record<string, string>): string => {
  const directory = mkdtempSync(join(tmpdir(), 'plex-staging-'));
  try {
    const secretsFile = join(directory, 'secrets.json');
    const outputFile = join(directory, 'output.ndjson');
    writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 });
    deployWorker(accountId, secretsFile, outputFile);
    return deployedUrl(readFileSync(outputFile, 'utf8'));
  } finally {
    rmSync(directory, { recursive: true });
  }
};

const main = async () => {
  const config = stagingConfig(parse(readFileSync('.env.staging', 'utf8')), 'cloudflare');
  console.log(`Cloudflare account: ${signedInAccount(config.accountId)}`);
  const bot = new Bot(config.token);
  const me = await bot.api.getMe();
  await assertFreeBot(bot.api, isStagingWorker);
  await assertLogChannel(bot.api, config.logChannel, me.id);
  await checkGoogle(config);
  await checkTmdb(config);
  await checkWatchdog(config);
  const url = deploy(config.accountId, workerSecrets(config, me));
  console.log('Waiting for the bot to answer, up to a few minutes on the first deployment');
  await waitForWorker(url, config.webhookSecret);
  await connectTelegram(bot, config, url);
  console.log(
    JSON.stringify({
      staging: `@${me.username}`,
      sheetsCopy: Boolean(config.spreadsheet),
      plexChecks: Boolean(config.plexToken),
      tmdbTitles: Boolean(config.tmdbToken),
      driveBackup: Boolean(config.watchdog),
    })
  );
  if (process.argv.includes('--exercise')) {
    await exercise(bot, config, url);
  }
};

main().catch(reportFailure);
