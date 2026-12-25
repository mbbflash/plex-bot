import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { parse } from 'dotenv';
import { Bot } from 'grammy';
import { assert } from './aws-cli';
import { readBackup } from './backup-keys';
import { deleteWorkerSecret, setWorkerSecret, signedInAccount, workerUrl } from './cloudflare-cli';
import { exported, rehearse, type Call } from './database-rehearsal';
import {
  blockedUsers,
  checkedTables,
  differences,
  keepBlocks,
  readSpreadsheet,
  restoreTarget,
} from './database-source';
import { stackName, stagingConfig, type StagingConfig } from './staging-config';
import { reportFailure } from './staging-telegram';
import {
  maintenancePath,
  type MaintenanceReport,
  type SavedTables,
} from '../src/cloudflare/maintenance';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { createDocument } from '../src/infrastructure/google-document';

const SECRET = 'MAINTENANCE_SECRET';
const ATTEMPTS = 40;
const RETRY_MS = 3_000;
const usage =
  'Use: npm run database:cloudflare -- status | rehearse | copy | backup | export NAME.backup.json | import [NAME.backup.json | NAME.backup.enc.json --key=NAME.backup-key.pem] [--replace] | restore 2026-12-31T18:30';

const problems: Record<string, string> = {
  'not-empty': 'The database already has requests; repeat with --replace to overwrite them',
  'copy-incomplete':
    'The Google Sheets copy is not complete; wait a minute, repeat, then read the bot logs',
  'backup-off': 'Backups are not configured; see "Alerts and backups" in the guide',
  'backup-failed': 'The Google script did not receive the backup; read the bot logs',
  'invalid-data': 'The bot refused the imported data and went back to the previous database',
};

const caller =
  (url: string, secret: string): Call =>
  async (request) => {
    /* oxlint-disable no-await-in-loop -- un segreto nuovo impiega qualche secondo ad arrivare ovunque */
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(new URL(maintenancePath, url), {
        method: 'POST',
        headers: { 'content-type': 'application/json', [webhookSecretHeader]: secret },
        body: JSON.stringify(request),
        redirect: 'error',
        signal: AbortSignal.timeout(60_000),
      });
      if (response.status !== 401) {
        assert(response.ok || response.status === 409, 'The bot failed; read its logs');
        const report = (await response.json()) as MaintenanceReport;
        assert(report.ok, problems[report.problem ?? ''] ?? 'The operation was refused');
        return report;
      }
      assert(attempt < ATTEMPTS, 'The bot does not accept the maintenance access; try again');
      await wait(RETRY_MS);
    }
    /* oxlint-enable no-await-in-loop */
  };

const sourceTables = async (
  config: StagingConfig,
  file?: string,
  keyFile?: string
): Promise<SavedTables> => {
  if (file?.endsWith('.enc.json')) {
    const { createdAt, tables } = await readBackup(file, keyFile);
    console.log(`Backup of ${createdAt}`);
    return tables;
  }
  if (file) {
    assert(existsSync(file), `Missing file ${file}`);
    return checkedTables(JSON.parse(readFileSync(file, 'utf8')) as SavedTables);
  }
  assert(config.google, 'Set the Google values in .env.staging, or name a file to import');
  return readSpreadsheet(createDocument(JSON.parse(config.google), config.importSpreadsheet));
};

/** Prepara tutto ciò che può fallire prima di aprire l'accesso al database. */
const planned = async (config: StagingConfig, args: string[]) => {
  const [operation, target] = args.filter((arg) => !arg.startsWith('--'));
  const document = () =>
    config.google ? createDocument(JSON.parse(config.google), config.spreadsheet) : undefined;
  if (operation === 'status' || operation === 'copy' || operation === 'backup') {
    return async (call: Call) => call({ action: operation });
  }
  if (operation === 'rehearse') {
    return async (call: Call) => rehearse(call, document());
  }
  if (operation === 'export') {
    // Solo questa estensione è ignorata da Git: la copia contiene ID e nomi degli utenti.
    assert(target?.endsWith('.backup.json'), usage);
    assert(!existsSync(target), `${target} already exists`);
    return async (call: Call) => {
      const tables = await exported(call);
      writeFileSync(target, JSON.stringify(tables, null, 2), { flag: 'wx', mode: 0o600 });
      return { saved: target, requests: tables.requests.length };
    };
  }
  if (operation === 'import') {
    const key = args.find((arg) => arg.startsWith('--key='))?.slice('--key='.length);
    const source = await sourceTables(config, target, key);
    return async (call: Call) => {
      const { tables, kept } = keepBlocks(source, await exported(call));
      const report = await call({
        action: 'import',
        tables,
        replace: args.includes('--replace'),
      });
      const different = differences(tables, await exported(call));
      assert(
        !different.length,
        `Imported data differs in ${different.join(', ')}; go back with: restore ${report.undo}`
      );
      return { ...report, verified: true, blockedUsersKept: kept };
    };
  }
  assert(operation === 'restore', usage);
  const to = restoreTarget(target);
  return async (call: Call) => {
    const before = blockedUsers(await exported(call));
    const report = await call({ action: 'restore', to });
    const after = blockedUsers(await exported(call));
    // Il ripristino riporta tutto a quel momento: chi è stato escluso dopo va escluso di nuovo.
    const readmitted = [...before.keys()].filter((id) => !after.has(id));
    return { ...report, excludeAgainWithUtenti: readmitted };
  };
};

const main = async () => {
  const config = stagingConfig(parse(readFileSync('.env.staging', 'utf8')), 'cloudflare');
  const run = await planned(config, process.argv.slice(2));
  console.log(`Cloudflare account: ${signedInAccount(config.accountId)}`);
  const { url } = await new Bot(config.token).api.getWebhookInfo();
  assert(url, 'Deploy the bot first: npm run deploy:cloudflare');
  // Chi ha solo il token di Telegram può cambiare quell'indirizzo: i dati vanno al Worker vero.
  const own = await workerUrl(config.accountId, stackName);
  assert(
    url.replace(/\/$/, '') === own,
    'Telegram points to a different address than your Worker; if you did not change it, renew the bot token'
  );
  const secret = randomBytes(32).toString('hex');
  setWorkerSecret(config.accountId, stackName, SECRET, secret);
  try {
    console.log(JSON.stringify(await run(caller(own, secret)), null, 2));
  } finally {
    deleteWorkerSecret(config.accountId, stackName, SECRET);
  }
};

main().catch(reportFailure);
