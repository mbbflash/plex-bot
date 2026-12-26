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
import {
  checkData,
  previousFile,
  previousWebhook,
  readPrevious,
  restorePrevious,
  savePrevious,
} from './webhook-switch';

const usage =
  'Use: npm run switch:production (checks only) | -- --now [--without-comparison] | -- --back';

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

const goBack = async (context: Context, connected: boolean) => {
  const { bot, config } = context;
  const previous = readPrevious((await bot.api.getMe()).id);
  assert(connected, 'Telegram does not point to this Worker: there is nothing to undo');
  await putToSleep(context);
  await restorePrevious(bot.api, previous, config.previousWebhookSecret);
  console.log(
    'Telegram points to the previous server again and this bot is asleep. Requests made in the meantime are only in this database; save them with: npm run database:production -- export NAME.backup.json'
  );
};

const main = async () => {
  const [now, back] = ['--now', '--back'].map((flag) => process.argv.includes(flag));
  assert(!(now && back), usage);
  const config = readConfig(production);
  console.log(`Cloudflare account: ${signedInAccount(config.accountId)}`);
  const bot = new Bot(config.token);
  const url = await workerUrl(config.accountId, production.worker);
  await assertPublished(url, production);
  const context = { bot, config, url };
  const info = await bot.api.getWebhookInfo();
  const connected = info.url?.replace(/\/$/, '') === url;
  if (back) {
    await goBack(context, connected);
    return;
  }
  const me = await bot.api.getMe();
  await assertLogChannel(bot.api, config.logChannel, me.id);
  const previous = previousWebhook(me.id, info);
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
    console.log('Telegram already points to this bot, and it is awake. Nothing to do');
    return;
  }
  if (!now) {
    console.log('Checks passed, nothing was moved. To move Telegram here add: -- --now');
    return;
  }
  if (info.url && !connected) {
    savePrevious(previous);
    console.log(`Previous server saved in ${previousFile}`);
  }
  await moveHere(context);
  console.log('Telegram now points to this bot. To go back: npm run switch:production -- --back');
};

/** Finisce con il comando, anche se fallisce; serve ai test. */
export const finished = main().catch(reportFailure);
