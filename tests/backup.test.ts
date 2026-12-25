import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'dotenv';
import { newBackupSetup, readBackup } from '../scripts/backup-keys';
import { stagingConfig, workerSecrets } from '../scripts/staging-config';
import { checkWatchdog } from '../scripts/staging-services';
import { openBackup, sealBackup } from '../src/cloudflare/backup-file';
import type { SavedTables } from '../src/cloudflare/maintenance';
import { tableNames } from '../src/infrastructure/stored-tables';
import { backupKeys, googleScript, scriptAddress } from './support/watchdog';

const keys = backupKeys();
const tables = {
  ...Object.fromEntries(tableNames.map((name) => [name, []])),
  requests: [{ request_id: 'r1', id: 'tt1', title: 'Città àèì 🎬', users: '7' }],
} as unknown as SavedTables;

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'backup-test-'));
});
afterEach(() => rmSync(directory, { recursive: true }));

it('gives back the same data and never shows it in the file', async () => {
  const text = await sealBackup(tables, keys.publicKey, 0);
  expect(text).not.toContain('tt1');
  expect(await openBackup(text, keys.privateKey)).toEqual({
    createdAt: '1970-01-01T00:00:00.000Z',
    tables,
  });
  const other = JSON.parse(await sealBackup(tables, keys.publicKey, 0));
  const { key, iv } = JSON.parse(text);
  expect([other.key, other.iv]).not.toEqual([key, iv]);
});

it('refuses a changed file, a changed date and another key', async () => {
  const sealed = JSON.parse(await sealBackup(tables, keys.publicKey));
  const data = Buffer.from(sealed.data, 'base64');
  data[0] ^= 1;
  for (const changed of [
    { data: data.toString('base64') },
    { createdAt: '2020-01-01T00:00:00.000Z' },
    { version: 2 },
  ]) {
    const text = JSON.stringify({ ...sealed, ...changed });
    await expect(openBackup(text, keys.privateKey)).rejects.toThrow();
  }
  await expect(openBackup(JSON.stringify(sealed), backupKeys().privateKey)).rejects.toThrow();
});

it('opens on the PC what the bot sealed with the prepared keys', async () => {
  const script = readFileSync('infra/google-watchdog.gs', 'utf8');
  const setup = newBackupSetup('A=1\nWATCHDOG_SECRET=\n# fine', script);
  const values = parse(setup.env);
  expect(values.A).toBe('1');
  expect(setup.script).toContain(`const SECRET = '${values.WATCHDOG_SECRET}'`);
  expect(setup.env.match(/WATCHDOG_SECRET/g)).toHaveLength(1);
  expect(setup.env).not.toContain('PRIVATE');
  expect(() => newBackupSetup(setup.env, script)).toThrow('already configured');

  const file = join(directory, 'a.backup.enc.json');
  const keyFile = join(directory, 'a.backup-key.pem');
  writeFileSync(file, await sealBackup(tables, values.BACKUP_PUBLIC_KEY));
  writeFileSync(keyFile, setup.privateKey);
  expect((await readBackup(file, keyFile)).tables).toEqual(tables);
  await expect(readBackup(file)).rejects.toThrow('--key=');
  writeFileSync(keyFile, keys.pem);
  await expect(readBackup(file, keyFile)).rejects.toThrow('wrong key or damaged');
  writeFileSync(keyFile, 'segreto');
  await expect(readBackup(file, keyFile)).rejects.toThrow('wrong key or damaged');
});

it('uploads the three values and tries the script before deploying', async () => {
  const base = {
    CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
    TELEGRAM_BOT_TOKEN: 'token',
    TELEGRAM_LOG_CHANNEL_ID: '-1',
  };
  const watchdog = {
    WATCHDOG_URL: scriptAddress,
    WATCHDOG_SECRET: 'b'.repeat(64),
    BACKUP_PUBLIC_KEY: keys.publicKey,
  };
  const me = { id: 1, is_bot: true, first_name: 'Bot', username: 'bot' } as Parameters<
    typeof workerSecrets
  >[1];
  const config = stagingConfig({ ...base, ...watchdog }, 'cloudflare');
  expect(workerSecrets(config, me)).toMatchObject(watchdog);
  const none = stagingConfig(base, 'cloudflare');
  expect(workerSecrets(none, me)).not.toHaveProperty('WATCHDOG_URL');
  expect(() => stagingConfig({ ...base, WATCHDOG_URL: scriptAddress }, 'cloudflare')).toThrow(
    'together'
  );
  const { asFetch, messages } = googleScript();
  await checkWatchdog(none, asFetch);
  expect(messages).toHaveLength(0);
  await checkWatchdog(config, asFetch);
  expect(messages).toEqual([{ kind: 'ping', secret: watchdog.WATCHDOG_SECRET }]);
  const refused = googleScript(undefined, () => ({ ok: false }));
  await expect(checkWatchdog(config, refused.asFetch)).rejects.toThrow('does not answer');
});
