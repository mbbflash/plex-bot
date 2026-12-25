import { readFileSync } from 'node:fs';
import { crc32, inflateRawSync } from 'node:zlib';
import type { BotFullInfo } from 'grammy/types';
import {
  isStagingWorker,
  stackParameters,
  stagingConfig,
  workerSecrets,
} from '../scripts/staging-config';
import { zipFiles } from '../scripts/staging-package';

const required = {
  AWS_ACCOUNT_ID: '123456789012',
  TELEGRAM_BOT_TOKEN: '1:token',
  TELEGRAM_LOG_CHANNEL_ID: '-100',
};
const me = { id: 1, is_bot: true, first_name: 'Prova', username: 'prova_bot' } as BotFullInfo;

it('needs only the account, the bot and the channel', () => {
  const config = stagingConfig(required);
  expect(config).toMatchObject({ google: '', spreadsheet: '', plexToken: '' });
  expect(config.webhookSecret).toMatch(/^[a-f\d]{64}$/);
  expect(stagingConfig(required).webhookSecret).not.toBe(config.webhookSecret);
});

it.each([
  [{ AWS_ACCOUNT_ID: '' }, 'Missing AWS_ACCOUNT_ID'],
  [{ AWS_ACCOUNT_ID: '12' }, '12 digits'],
  [{ AWS_REGION: 'Milano' }, 'AWS_REGION'],
  [{ GOOGLE_SPREADSHEET_ID: 'sheet' }, 'both Google values'],
  [{ PLEX_TOKEN: 'token' }, 'all Plex values'],
  [{ TMDB_READ_ACCESS_TOKEN: 'token' }, 'both TMDB values'],
  [{ PLEX_BASE_URL: 'http://plex.test' }, 'all Plex values'],
  [{ DONATION_URL: 'http://example.test' }, 'DONATION_URL'],
  [{ CONTACT_URL: 'http://example.test' }, 'CONTACT_URL'],
])('refuses an incomplete configuration %j', (values, message) => {
  expect(() => stagingConfig({ ...required, ...values })).toThrow(message);
});

it('compacts the Google key and never prints an invalid one', () => {
  const google = { ...required, GOOGLE_SPREADSHEET_ID: 'sheet' };
  const valid = stagingConfig({ ...google, GOOGLE_SERVICE_ACCOUNT_JSON: '{\n  "a": 1\n}' });
  expect(valid.google).toBe('{"a":1}');
  expect(() => stagingConfig({ ...google, GOOGLE_SERVICE_ACCOUNT_JSON: 'private-key' })).toThrow(
    /^GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON$/
  );
});

it('reserves an execution only where the account allows it', () => {
  const config = stagingConfig(required);
  expect(stackParameters(config, me, 10)).toContain('ReservedConcurrency=');
  expect(stackParameters(config, me, 1000)).toContain('ReservedConcurrency=1');
  expect(() => stackParameters({ ...config, google: 'x'.repeat(4000) }, me, 10)).toThrow('4 KB');
});

it('passes only parameters that the template declares, all of them', () => {
  const template = readFileSync('infra/bot-stack.yml', 'utf8');
  const declared = template.split('\nParameters:')[1].split('\nConditions:')[0];
  const names = [...declared.matchAll(/^ {2}(\w+):/gm)].map((match) => match[1]);
  const passed = stackParameters(stagingConfig(required), me, 10).map((item) => item.split('=')[0]);
  expect(passed.toSorted()).toEqual(names.toSorted());
  expect(template).toContain('BillingMode: PROVISIONED');
  expect(template).not.toMatch(/PAY_PER_REQUEST|\d{12}/);
});

it('writes a standard archive with readable Unix permissions', () => {
  const content = Buffer.from('uno'.repeat(100));
  const archive = zipFiles([{ name: 'index.js', content }]);
  const size = archive.readUInt32LE(18);
  const start = 30 + 'index.js'.length;
  expect(archive.readUInt32LE(0)).toBe(0x04034b50);
  expect(archive.readUInt32LE(14)).toBe(crc32(content));
  expect(inflateRawSync(archive.subarray(start, start + size))).toEqual(content);
  const directory = archive.readUInt32LE(archive.length - 6);
  expect(archive.readUInt32LE(directory)).toBe(0x02014b50);
  expect(archive.readUInt32LE(directory + 38) >>> 16).toBe(0o100644);
});

it('asks only for the Cloudflare account and uploads only the values that are set', () => {
  const cloudflare = { ...required, AWS_ACCOUNT_ID: '', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32) };
  const config = stagingConfig(cloudflare, 'cloudflare');
  expect(config.accountId).toBe('a'.repeat(32));
  expect(workerSecrets(config, me)).toEqual({
    TELEGRAM_BOT_TOKEN: '1:token',
    TELEGRAM_BOT_INFO_JSON: JSON.stringify(me),
    BOT_LABEL: 'Cloudflare',
    TELEGRAM_LOG_CHANNEL_ID: '-100',
    TELEGRAM_WEBHOOK_SECRET: config.webhookSecret,
  });
  expect(() => stagingConfig(required, 'cloudflare')).toThrow('Missing CLOUDFLARE_ACCOUNT_ID');
  expect(() => stagingConfig({ ...cloudflare, CLOUDFLARE_ACCOUNT_ID: 'x' }, 'cloudflare')).toThrow(
    '32 hexadecimal'
  );
});

it('recognizes only its own workers.dev address', () => {
  expect(isStagingWorker('https://plex-bot-staging.prova.workers.dev')).toBe(true);
  expect(isStagingWorker('https://other.prova.workers.dev')).toBe(false);
  expect(isStagingWorker('https://plex-bot-staging.prova.workers.dev.other.test')).toBe(false);
});
