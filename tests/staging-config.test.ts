import type { BotFullInfo } from 'grammy/types';
import { isStagingWorker, stagingConfig, workerSecrets } from '../scripts/staging-config';

const required = {
  CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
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
  [{ CLOUDFLARE_ACCOUNT_ID: '' }, 'Missing CLOUDFLARE_ACCOUNT_ID'],
  [{ CLOUDFLARE_ACCOUNT_ID: 'x' }, '32 hexadecimal'],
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

it('uploads only the values that are set', () => {
  const config = stagingConfig(required);
  expect(config.accountId).toBe('a'.repeat(32));
  expect(workerSecrets(config, me)).toEqual({
    TELEGRAM_BOT_TOKEN: '1:token',
    TELEGRAM_BOT_INFO_JSON: JSON.stringify(me),
    BOT_LABEL: 'Cloudflare',
    TELEGRAM_LOG_CHANNEL_ID: '-100',
    TELEGRAM_WEBHOOK_SECRET: config.webhookSecret,
  });
});

it('recognizes only its own workers.dev address', () => {
  expect(isStagingWorker('https://plex-bot-staging.prova.workers.dev')).toBe(true);
  expect(isStagingWorker('https://other.prova.workers.dev')).toBe(false);
  expect(isStagingWorker('https://plex-bot-staging.prova.workers.dev.other.test')).toBe(false);
});
