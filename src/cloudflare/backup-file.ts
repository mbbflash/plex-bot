import type { SavedTables } from './maintenance';

/** Un backup chiuso: solo la chiave privata, che il bot non ha, può riaprirlo. */
export interface SealedBackup {
  version: 1;
  createdAt: string;
  key: string;
  iv: string;
  data: string;
}

const rsa = { name: 'RSA-OAEP', hash: 'SHA-256' };
const base64 = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) =>
  Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64');
const bytesOf = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));
const boundDate = (createdAt: string) => new TextEncoder().encode(`plex-bot-backup:1:${createdAt}`);

/** Ogni file ha la propria chiave AES, a sua volta chiusa con la chiave RSA pubblica. */
export const sealBackup = async (
  tables: SavedTables,
  publicKey: string,
  now = Date.now()
): Promise<string> => {
  const { subtle } = crypto;
  const owner = await subtle.importKey('spki', bytesOf(publicKey), rsa, false, ['encrypt']);
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const createdAt = new Date(now).toISOString();
  const data = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: boundDate(createdAt) },
    key,
    new TextEncoder().encode(JSON.stringify(tables))
  );
  return JSON.stringify({
    version: 1,
    createdAt,
    key: base64(await subtle.encrypt(rsa, owner, raw)),
    iv: base64(iv),
    data: base64(data),
  } satisfies SealedBackup);
};

/** Usata solo dal comando sul PC. Un file alterato o una chiave diversa danno errore. */
export const openBackup = async (
  text: string,
  privateKey: string
): Promise<{ createdAt: string; tables: SavedTables }> => {
  const { subtle } = crypto;
  const sealed = JSON.parse(text) as SealedBackup;
  if (sealed.version !== 1) {
    throw new Error('Unknown backup version');
  }
  const owner = await subtle.importKey('pkcs8', bytesOf(privateKey), rsa, false, ['decrypt']);
  const raw = await subtle.decrypt(rsa, owner, bytesOf(sealed.key));
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const data = await subtle.decrypt(
    { name: 'AES-GCM', iv: bytesOf(sealed.iv), additionalData: boundDate(sealed.createdAt) },
    key,
    bytesOf(sealed.data)
  );
  return {
    createdAt: sealed.createdAt,
    tables: JSON.parse(new TextDecoder().decode(data)) as SavedTables,
  };
};
