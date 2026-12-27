import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Bot } from 'grammy';
import { assert } from './checks';
import { readBackup } from './backup-keys';
import { signedInAccount, workerUrl } from './cloudflare-cli';
import { exported, rehearse, type Call } from './database-rehearsal';
import {
  blockedUsers,
  checkedTables,
  differences,
  keepBlocks,
  readSpreadsheet,
  restoreTarget,
} from './database-source';
import { readConfig, type DeployConfig } from './deploy-config';
import { reportFailure } from './deploy-telegram';
import { withMaintenance } from './maintenance-access';
import { chosenTarget } from './target';
import type { SavedTables } from '../src/cloudflare/maintenance';
import { createDocument } from '../src/infrastructure/google-document';

const target = chosenTarget();
const usage = `Use: ${target.commands.database} -- status | rehearse | copy | backup | export NAME.backup.json | import [NAME.backup.json | NAME.backup.enc.json --key=NAME.backup-key.pem] [--replace] | restore 2026-12-31T18:30`;

const sourceTables = async (
  config: DeployConfig,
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
  assert(
    config.google && config.importSpreadsheet,
    `Set the Google values and IMPORT_SPREADSHEET_ID in ${target.envFile}, or name a file to import`
  );
  return readSpreadsheet(createDocument(JSON.parse(config.google), config.importSpreadsheet));
};

/** Prepara tutto ciò che può fallire prima di aprire l'accesso al database. */
const planned = async (config: DeployConfig, args: string[]) => {
  const [operation, name] = args.filter((arg) => !arg.startsWith('--'));
  const document = () =>
    config.google ? createDocument(JSON.parse(config.google), config.spreadsheet) : undefined;
  if (operation === 'status' || operation === 'copy' || operation === 'backup') {
    return async (call: Call) => call({ action: operation });
  }
  if (operation === 'rehearse') {
    assert(
      target.name === 'staging',
      'The rehearsal rewrites the database: use it only on staging'
    );
    return async (call: Call) => rehearse(call, document());
  }
  if (operation === 'export') {
    // Solo questa estensione è ignorata da Git: la copia contiene ID e nomi degli utenti.
    assert(name?.endsWith('.backup.json'), usage);
    assert(!existsSync(name), `${name} already exists`);
    return async (call: Call) => {
      const tables = await exported(call);
      writeFileSync(name, JSON.stringify(tables, null, 2), { flag: 'wx', mode: 0o600 });
      return { saved: name, requests: tables.requests.length };
    };
  }
  if (operation === 'import') {
    const key = args.find((arg) => arg.startsWith('--key='))?.slice('--key='.length);
    const source = await sourceTables(config, name, key);
    return async (call: Call) => {
      if (target.name === 'production' && !name) {
        // Dopo il passaggio il foglio è vecchio: importarlo cancellerebbe le richieste nuove.
        const { asleep } = await call({ action: 'status' });
        assert(asleep, 'The bot is already in use: import only a backup file');
      }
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
  const to = restoreTarget(name);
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
  const config = readConfig(target);
  const run = await planned(config, process.argv.slice(2));
  console.log(`Cloudflare account: ${signedInAccount(config.accountId)}`);
  const own = await workerUrl(config.accountId, target.worker);
  if (target.name === 'staging') {
    const { url } = await new Bot(config.token).api.getWebhookInfo();
    assert(url, `Deploy the bot first: ${target.commands.deploy}`);
    // Chi ha solo il token di Telegram può cambiare quell'indirizzo: i dati vanno al Worker vero.
    assert(
      url.replace(/\/$/, '') === own,
      'Telegram points to a different address than your Worker; if you did not change it, renew the bot token'
    );
  }
  const report = await withMaintenance(
    config.accountId,
    target,
    own,
    run as (call: Call) => Promise<unknown>
  );
  console.log(JSON.stringify(report, null, 2));
};

main().catch(reportFailure);
