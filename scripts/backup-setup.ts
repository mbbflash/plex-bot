import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { assert } from './aws-cli';
import { newBackupSetup } from './backup-keys';
import { reportFailure } from './staging-telegram';

const KEY_FILE = 'staging.backup-key.pem';
const SCRIPT_FILE = 'google-watchdog.local.gs';

const main = async () => {
  assert(existsSync('.env.staging'), 'Create .env.staging first, from .env.staging.example');
  for (const file of [KEY_FILE, SCRIPT_FILE]) {
    assert(!existsSync(file), `${file} already exists; move it away before starting over`);
  }
  const setup = newBackupSetup(
    readFileSync('.env.staging', 'utf8'),
    readFileSync('infra/google-watchdog.gs', 'utf8')
  );
  // Prima la chiave: se manca, i backup chiusi con quella pubblica non si aprono.
  writeFileSync(KEY_FILE, setup.privateKey, { flag: 'wx', mode: 0o600 });
  writeFileSync(SCRIPT_FILE, setup.script, { flag: 'wx', mode: 0o600 });
  writeFileSync('.env.staging', setup.env, { mode: 0o600 });
  console.log(
    [
      `1. Keep ${KEY_FILE} in a password manager, not on Google Drive: without it the backups cannot be opened`,
      `2. Paste ${SCRIPT_FILE} in a new project on https://script.google.com and run "setup"`,
      '3. Deploy it as a web app, executed as you, with access for anyone',
      '4. Put the address ending in /exec in WATCHDOG_URL and run: npm run deploy:cloudflare',
      `5. Delete ${SCRIPT_FILE}: it contains the secret`,
    ].join('\n')
  );
};

main().catch(reportFailure);
