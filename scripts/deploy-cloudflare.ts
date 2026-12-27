import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Bot } from 'grammy';
import { assertRelease, currentBuild, git } from './build-metadata';
import { assert, CheckFailure } from './checks';
import { writeCreditsAssets } from './credits-images';
import { writeRecapCovers } from './recap-covers';
import { deployedUrl, deployWorker, signedInAccount, workerUrl } from './cloudflare-cli';
import {
  isOwnWorker,
  readConfig,
  standbySecret,
  workerSecrets,
  type DeployConfig,
} from './deploy-config';
import { checkGoogle, checkTmdb, checkUsage, checkWatchdog } from './deploy-services';
import {
  assertFreeBot,
  assertLogChannel,
  connectWebhook,
  registerMenus,
  reportFailure,
  waitForWorker,
} from './deploy-telegram';
import { tryStaging } from './staging-trial';
import { chosenTarget, type Target } from './target';

/** Un'immagine mancante non ferma il rilascio: `/credits` e il recap restano un testo. */
const prepareImages = async (config: DeployConfig, target: Target, assets: string) => {
  try {
    const url = await workerUrl(config.accountId, target.worker);
    const credits = await writeCreditsAssets(config, url, assets);
    return { assets, secrets: { ...credits, ...(await writeRecapCovers(config, url, assets)) } };
  } catch (error) {
    // Al primo rilascio in un account l'indirizzo del Worker non esiste ancora.
    const reason = error instanceof CheckFailure ? error.message : 'unexpected error';
    console.warn(`/credits and the recap will have no image: ${reason}. Deploy again to add it`);
    return { secrets: {} };
  }
};

const deploy = async (
  config: DeployConfig,
  target: Target,
  secrets: Record<string, string>
): Promise<string> => {
  const defines = currentBuild();
  const directory = mkdtempSync(join(tmpdir(), 'plex-bot-'));
  try {
    const secretsFile = join(directory, 'secrets.json');
    const outputFile = join(directory, 'output.ndjson');
    const images = await prepareImages(config, target, join(directory, 'assets'));
    const values = JSON.stringify({ ...secrets, ...images.secrets });
    writeFileSync(secretsFile, values, { mode: 0o600 });
    const { assets } = images;
    deployWorker(config.accountId, target.config, { secretsFile, outputFile, defines, assets });
    return deployedUrl(readFileSync(outputFile, 'utf8'));
  } finally {
    rmSync(directory, { recursive: true });
  }
};

/**
 * Lo staging si collega da solo a Telegram. La produzione aggiorna un bot già collegato; se
 * risponde ancora un altro server viene pubblicata in attesa, e lo spostamento è un altro comando.
 */
const startsAwake = async (bot: Bot, target: Target, config: DeployConfig): Promise<boolean> => {
  if (target.name === 'staging') {
    await assertFreeBot(bot.api, (url) => isOwnWorker(url, target));
    return true;
  }
  const { url = '' } = await bot.api.getWebhookInfo();
  if (!isOwnWorker(url, target)) {
    return false;
  }
  assert(
    url.replace(/\/$/, '') === (await workerUrl(config.accountId, target.worker)),
    'Telegram points to a Worker with this name in another Cloudflare account'
  );
  return true;
};

const main = async () => {
  const target = chosenTarget();
  const withExercise = process.argv.includes('--exercise');
  if (target.name === 'production') {
    assert(!withExercise, 'The exercise creates requests: use it only on staging');
    assertRelease(git('status', '--porcelain'), {
      source: readFileSync('src/domain/app-version.ts', 'utf8'),
      changelog: readFileSync('CHANGELOG.md', 'utf8'),
    });
  }
  const config = readConfig(target);
  console.log(`Cloudflare account: ${signedInAccount(config.accountId)}`);
  const bot = new Bot(config.token);
  const me = await bot.api.getMe();
  const awake = await startsAwake(bot, target, config);
  await assertLogChannel(bot.api, config.logChannel, me.id);
  if (config.recapChannel) {
    await assertLogChannel(bot.api, config.recapChannel, me.id, 'RECAP_CHANNEL_ID');
  }
  await checkGoogle(config);
  await checkTmdb(config);
  await checkWatchdog(config);
  await checkUsage(config);
  const secrets = { ...workerSecrets(config, me), ...(!awake && { [standbySecret]: 'true' }) };
  const url = await deploy(config, target, secrets);
  console.log('Waiting for the bot to answer, up to a few minutes on the first deployment');
  await waitForWorker(url, config.webhookSecret, awake ? 'awake' : 'asleep');
  if (awake) {
    await connectWebhook(bot, config, url);
    await registerMenus(bot, config);
  } else {
    console.warn('Published but asleep; Telegram was not touched. Next: npm run switch:production');
  }
  console.log(
    JSON.stringify({
      [target.name]: `@${me.username}`,
      awake,
      sheetsCopy: Boolean(config.spreadsheet),
      plexChecks: Boolean(config.plexToken),
      tmdbTitles: Boolean(config.tmdbToken),
      driveBackup: Boolean(config.watchdog),
      freeLimits: Boolean(config.usage),
      recap: Boolean(config.recapChannel),
    })
  );
  if (withExercise) {
    await tryStaging(bot, config, url);
  }
};

/** Finisce con il comando, anche se fallisce; serve ai test. */
export const finished = main().catch(reportFailure);
