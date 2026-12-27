import { readFileSync } from 'node:fs';
import type { BotFullInfo } from 'grammy/types';
import { isOwnWorker, deployConfig, readConfig, workerSecrets } from '../scripts/deploy-config';
import { chosenTarget, production, staging } from '../scripts/target';

const required = {
  CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
  TELEGRAM_BOT_TOKEN: '1:token',
  TELEGRAM_LOG_CHANNEL_ID: '-100',
};
const live = {
  ...required,
  PLEX_TOKEN: 'token',
  PLEX_SERVER_MACHINE_ID: 'machine',
  PLEX_MOVIE_LIBRARY_IDS: '1',
  PLEX_SHOW_LIBRARY_IDS: '2',
};
const me = { id: 1, is_bot: true, first_name: 'Prova', username: 'prova_bot' } as BotFullInfo;

it('needs only the account, the bot and the channel', () => {
  const config = deployConfig(required);
  expect(config).toMatchObject({ google: '', spreadsheet: '', plexToken: '' });
  expect(config.webhookSecret).toMatch(/^[a-f\d]{64}$/);
  expect(deployConfig(required).webhookSecret).not.toBe(config.webhookSecret);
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
  expect(() => deployConfig({ ...required, ...values })).toThrow(message);
});

it('reads the values of the environment on GitHub', () => {
  jest.replaceProperty(process, 'env', { ...live, GITHUB_ACTIONS: 'true' });
  expect(readConfig(production)).toMatchObject({ token: '1:token', plexMovies: '1' });
  jest.restoreAllMocks();
});

it('compacts the Google key and never prints an invalid one', () => {
  const google = { ...required, GOOGLE_SPREADSHEET_ID: 'sheet' };
  const valid = deployConfig({ ...google, GOOGLE_SERVICE_ACCOUNT_JSON: '{\n  "a": 1\n}' });
  expect(valid.google).toBe('{"a":1}');
  expect(() => deployConfig({ ...google, GOOGLE_SERVICE_ACCOUNT_JSON: 'private-key' })).toThrow(
    /^GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON$/
  );
});

it('uploads only the values that are set', () => {
  const config = deployConfig(required);
  expect(config.accountId).toBe('a'.repeat(32));
  expect(workerSecrets(config, me)).toEqual({
    TELEGRAM_BOT_TOKEN: '1:token',
    TELEGRAM_BOT_INFO_JSON: JSON.stringify(me),
    BOT_LABEL: 'Cloudflare',
    TELEGRAM_LOG_CHANNEL_ID: '-100',
    TELEGRAM_WEBHOOK_SECRET: config.webhookSecret,
  });
});

it('accepts a recap only with Plex, and in staging only in the admin channel', () => {
  const channel = '-1001234567890';
  const recap = { ...live, TELEGRAM_LOG_CHANNEL_ID: channel, RECAP_CHANNEL_ID: channel };
  const named = deployConfig({ ...recap, RECAP_ANIME_LIBRARIES: 'Anime, Cartoon' });
  expect(workerSecrets(named, me)).toMatchObject({
    RECAP_CHANNEL_ID: channel,
    RECAP_ANIME_LIBRARIES: 'Anime, Cartoon',
  });
  expect(() => deployConfig({ ...recap, PLEX_TOKEN: '' })).toThrow('Plex');
  const other = { ...recap, RECAP_CHANNEL_ID: '-1009876543210' };
  expect(() => deployConfig(other)).toThrow('Outside production');
  expect(deployConfig(other, production).recapChannel).toBe('-1009876543210');
});

const own = (url: string) => isOwnWorker(url, staging);

it('recognizes only its own workers.dev address', () => {
  expect(own('https://plex-bot-staging.prova.workers.dev')).toBe(true);
  expect(own('https://other.prova.workers.dev')).toBe(false);
  expect(own('https://plex-bot-staging.prova.workers.dev.other.test')).toBe(false);
});

it('asks production for what staging can do without', () => {
  expect(() => deployConfig(required, production)).toThrow('Production needs the Plex values');
  expect(() => deployConfig({ ...live, TELEGRAM_BOT_TOKEN: '' }, production)).toThrow(
    'in .env.production'
  );
  expect(workerSecrets(deployConfig(live, production), me)).not.toHaveProperty('BOT_LABEL');
});

it('never writes over the spreadsheet of the previous bot', () => {
  const google = { ...live, GOOGLE_SERVICE_ACCOUNT_JSON: '{}', GOOGLE_SPREADSHEET_ID: 'new' };
  expect(() => deployConfig({ ...google, IMPORT_SPREADSHEET_ID: 'new' }, production)).toThrow(
    'must be a new spreadsheet'
  );
  expect(deployConfig(google, production).importSpreadsheet).toBe('');
  expect(deployConfig(google).importSpreadsheet).toBe('');
});

const read = ({ config }: typeof staging) => readFileSync(config, 'utf8');

it('keeps the two Workers equal except for name and stage', () => {
  const other = read(production)
    .replace(`"name": "${production.worker}"`, `"name": "${staging.worker}"`)
    .replace('"BOT_STAGE": "production"', '"BOT_STAGE": "staging"');
  expect(other).toBe(read(staging));
  expect(chosenTarget(['status'])).toBe(staging);
  expect(chosenTarget(['--production', 'status'])).toBe(production);
});
