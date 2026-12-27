import { Bot } from 'grammy';
import { createDocument } from '../src/infrastructure/google-document';
import { assert } from './checks';
import { deleteWorkerSecret, setWorkerSecret, signedInAccount, workerUrl } from './cloudflare-cli';
import { readSpreadsheet } from './database-source';
import { readConfig, standbySecret, type DeployConfig } from './deploy-config';
import {
  assertLogChannel,
  connectWebhook,
  registerMenus,
  reportFailure,
  waitForWorker,
} from './deploy-telegram';
import { assertPublished, withMaintenance } from './maintenance-access';
import { production } from './target';
import { checkData } from './check-data';

interface Context {
  bot: Bot;
  config: DeployConfig;
  url: string;
}

/** Ferma il bot e rinnova il segreto, così si può verificare che stia davvero aspettando. */
const putToSleep = async ({ config, url }: Context) => {
  setWorkerSecret(config.accountId, production.worker, standbySecret, 'true');
  setWorkerSecret(
    config.accountId,
    production.worker,
    'TELEGRAM_WEBHOOK_SECRET',
    config.webhookSecret
  );
  await waitForWorker(url, config.webhookSecret, 'asleep');
};

const sourceOf = async (config: DeployConfig) => {
  if (process.argv.includes('--without-comparison')) {
    return undefined;
  }
  assert(
    config.google && config.importSpreadsheet,
    'Set IMPORT_SPREADSHEET_ID to compare the data with the previous bot, or add --without-comparison'
  );
  return readSpreadsheet(createDocument(JSON.parse(config.google), config.importSpreadsheet));
};

/**
 * Prima Telegram, poi il risveglio: nel frattempo il bot rimanda gli aggiornamenti e Telegram li
 * conserva. Interrotto a metà, il comando si ripete senza danni.
 */
const moveHere = async (context: Context) => {
  const { bot, config, url } = context;
  await putToSleep(context);
  await connectWebhook(bot, config, url);
  deleteWorkerSecret(config.accountId, production.worker, standbySecret);
  await waitForWorker(url, config.webhookSecret);
  await registerMenus(bot, config);
};

const main = async () => {
  // Senza `--now` controlla soltanto.
  const now = process.argv.includes('--now');
  const config = readConfig(production);
  console.log(`Cloudflare account: ${signedInAccount(config.accountId)}`);
  const bot = new Bot(config.token);
  const url = await workerUrl(config.accountId, production.worker);
  await assertPublished(url, production);
  const context = { bot, config, url };
  const info = await bot.api.getWebhookInfo();
  const connected = info.url?.replace(/\/$/, '') === url;
  const me = await bot.api.getMe();
  await assertLogChannel(bot.api, config.logChannel, me.id);
  const source = connected ? undefined : await sourceOf(config);
  const report = await withMaintenance(config.accountId, production, url, async (call) =>
    connected ? call({ action: 'status' }) : checkData(call, source)
  );
  console.log(
    JSON.stringify({
      bot: `@${me.username}`,
      connected,
      previousServer: info.url && !connected ? new URL(info.url).host : !!info.url,
      ...report,
    })
  );
  if (connected && 'asleep' in report && !report.asleep) {
    if (now) {
      // L'ultimo passo di un comando interrotto: ripeterlo non cambia altro.
      await registerMenus(bot, config);
    }
    console.log('Telegram already points to this bot, and it is awake. Nothing else to do');
    return;
  }
  if (!now) {
    console.log('Checks passed, nothing was moved. To move Telegram here add: -- --now');
    return;
  }
  await moveHere(context);
  console.log('Telegram now points to this bot');
};

/** Finisce con il comando, anche se fallisce; serve ai test. */
export const finished = main().catch(reportFailure);
