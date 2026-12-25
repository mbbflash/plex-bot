import { generateKeyPairSync, createPrivateKey, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { assert } from './aws-cli';
import { checkedTables } from './database-source';
import { openBackup } from '../src/cloudflare/backup-file';
import type { SavedTables } from '../src/cloudflare/maintenance';

/** Apre un backup di Google Drive sul PC. Un file alterato e una chiave sbagliata sono rifiutati. */
export const readBackup = async (
  file: string,
  keyFile = ''
): Promise<{ createdAt: string; tables: SavedTables }> => {
  for (const path of [file, keyFile]) {
    assert(existsSync(path), `Missing file ${path || '--key=NAME.backup-key.pem'}`);
  }
  let opened: Awaited<ReturnType<typeof openBackup>> | undefined;
  try {
    const key = createPrivateKey(readFileSync(keyFile, 'utf8'));
    const der = key.export({ type: 'pkcs8', format: 'der' }).toString('base64');
    opened = await openBackup(readFileSync(file, 'utf8'), der);
  } catch {
    // L'errore originale può riportare parte della chiave o dei dati.
  }
  assert(opened, 'The backup does not open: wrong key or damaged file');
  return { ...opened, tables: checkedTables(opened.tables) };
};

const withValue = (env: string, name: string, value: string): string => {
  const line = new RegExp(`^${name}=.*$`, 'm');
  return line.test(env)
    ? env.replace(line, () => `${name}=${value}`)
    : `${env}${!env || env.endsWith('\n') ? '' : '\n'}${name}=${value}\n`;
};

/** Prepara chiavi e segreto senza sostituire mai quelli esistenti: i backup non si aprirebbero più. */
export const newBackupSetup = (env: string, script: string) => {
  const values = parse(env);
  assert(
    !values.WATCHDOG_SECRET?.trim() && !values.BACKUP_PUBLIC_KEY?.trim(),
    'Backups are already configured in .env.staging; empty both values only to start over with new keys'
  );
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const secret = randomBytes(32).toString('hex');
  const placeholder = 'INCOLLA_QUI_IL_SEGRETO';
  assert(script.includes(placeholder), 'infra/google-watchdog.gs has no place for the secret');
  return {
    privateKey,
    script: script.replace(placeholder, secret),
    env: withValue(
      withValue(env, 'WATCHDOG_SECRET', secret),
      'BACKUP_PUBLIC_KEY',
      publicKey.toString('base64')
    ),
  };
};
