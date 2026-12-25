import { randomBytes } from 'node:crypto';
import type { BotFullInfo } from 'grammy/types';
import { parseContacts } from '../src/domain/contact-url';
import { watchdogConfig } from '../src/cloudflare/watchdog';
import { parseDonationUrl } from '../src/domain/donation-url';
import { assert } from './checks';

export const workerName = 'plex-bot-staging';
type Values = Record<string, string | undefined>;

const plexNames = [
  'PLEX_TOKEN',
  'PLEX_SERVER_MACHINE_ID',
  'PLEX_MOVIE_LIBRARY_IDS',
  'PLEX_SHOW_LIBRARY_IDS',
];

/** Una riga incollata dal file scaricato da Google ha spesso a capo e spazi superflui. */
const compactJson = (name: string, value: string): string => {
  try {
    return JSON.stringify(JSON.parse(value));
  } catch {
    // Il messaggio di JSON.parse riporterebbe parte della chiave.
    assert(false, `${name} is not valid JSON`);
  }
};

const watchdog = (values: Values) => {
  try {
    return watchdogConfig(values);
  } catch (error) {
    return assert(false, `${(error as Error).message}; see "Alerts and backups" in the guide`);
  }
};

export const stagingConfig = (values: Values) => {
  const value = (name: string) => values[name]?.trim() ?? '';
  for (const name of ['CLOUDFLARE_ACCOUNT_ID', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_LOG_CHANNEL_ID']) {
    assert(value(name), `Missing ${name} in .env.staging`);
  }
  const accountId = value('CLOUDFLARE_ACCOUNT_ID');
  assert(
    /^[a-f\d]{32}$/.test(accountId),
    'CLOUDFLARE_ACCOUNT_ID must have 32 hexadecimal characters'
  );
  assert(
    Boolean(value('GOOGLE_SERVICE_ACCOUNT_JSON')) === Boolean(value('GOOGLE_SPREADSHEET_ID')),
    'Set both Google values, or leave both empty to skip the Sheets copy'
  );
  const plex = [...plexNames, 'PLEX_BASE_URL'].filter((name) => value(name));
  assert(
    !plex.length || plexNames.every((name) => value(name)),
    'Set all Plex values, or leave them empty to skip Plex checks'
  );
  assert(
    !value('PLEX_BASE_URL') || value('PLEX_BASE_URL').startsWith('https://'),
    'PLEX_BASE_URL must start with https://; leave it empty to find the server through plex.tv'
  );
  assert(
    Boolean(value('TMDB_READ_ACCESS_TOKEN')) === Boolean(value('TMDB_ATTRIBUTION_LOGO_URL')),
    'Set both TMDB values, or leave both empty to search titles on IMDb'
  );
  const google = value('GOOGLE_SERVICE_ACCOUNT_JSON');
  const contacts = parseContacts(values);
  return {
    accountId,
    token: value('TELEGRAM_BOT_TOKEN'),
    logChannel: value('TELEGRAM_LOG_CHANNEL_ID'),
    // Nuovo a ogni rilascio e registrato subito dopo su Telegram: non serve conservarlo.
    webhookSecret: randomBytes(32).toString('hex'),
    google: google && compactJson('GOOGLE_SERVICE_ACCOUNT_JSON', google),
    spreadsheet: value('GOOGLE_SPREADSHEET_ID'),
    importSpreadsheet: value('IMPORT_SPREADSHEET_ID') || value('GOOGLE_SPREADSHEET_ID'),
    plexBaseUrl: value('PLEX_BASE_URL'),
    plexToken: value('PLEX_TOKEN'),
    plexMachineId: value('PLEX_SERVER_MACHINE_ID'),
    plexMovies: value('PLEX_MOVIE_LIBRARY_IDS'),
    plexShows: value('PLEX_SHOW_LIBRARY_IDS'),
    donationUrl: parseDonationUrl(value('DONATION_URL')) ?? '',
    contactUrl: contacts.owner ?? '',
    secondContactName: contacts.second?.name ?? '',
    secondContactUrl: contacts.second?.url ?? '',
    simpleFlow: value('SIMPLE_FLOW_ENABLED'),
    /** Segnale e backup verso lo script Google. */
    watchdog: watchdog(values),
    tmdbToken: value('TMDB_READ_ACCESS_TOKEN'),
    tmdbLogo: value('TMDB_ATTRIBUTION_LOGO_URL'),
  };
};
export type StagingConfig = ReturnType<typeof stagingConfig>;

export const isStagingWorker = (url: string) =>
  new RegExp(`^https://${workerName}\\.[^./]+\\.workers\\.dev/?$`).test(url);

/** Su Cloudflare ogni valore è un segreto del Worker; quelli facoltativi vuoti non si caricano. */
export const workerSecrets = (config: StagingConfig, me: BotFullInfo): Record<string, string> => {
  const { id, is_bot, first_name, username } = me;
  const secrets = {
    TELEGRAM_BOT_TOKEN: config.token,
    TELEGRAM_BOT_INFO_JSON: JSON.stringify({ id, is_bot, first_name, username }),
    TELEGRAM_LOG_CHANNEL_ID: config.logChannel,
    TELEGRAM_WEBHOOK_SECRET: config.webhookSecret,
    GOOGLE_SERVICE_ACCOUNT_JSON: config.google,
    GOOGLE_SPREADSHEET_ID: config.spreadsheet,
    PLEX_BASE_URL: config.plexBaseUrl,
    PLEX_TOKEN: config.plexToken,
    PLEX_SERVER_MACHINE_ID: config.plexMachineId,
    PLEX_MOVIE_LIBRARY_IDS: config.plexMovies,
    PLEX_SHOW_LIBRARY_IDS: config.plexShows,
    DONATION_URL: config.donationUrl,
    CONTACT_URL: config.contactUrl,
    SECOND_CONTACT_NAME: config.secondContactName,
    SECOND_CONTACT_URL: config.secondContactUrl,
    WATCHDOG_URL: config.watchdog?.url ?? '',
    WATCHDOG_SECRET: config.watchdog?.secret ?? '',
    BACKUP_PUBLIC_KEY: config.watchdog?.publicKey ?? '',
    BOT_LABEL: 'Cloudflare',
    SIMPLE_FLOW_ENABLED: config.simpleFlow,
    TMDB_READ_ACCESS_TOKEN: config.tmdbToken,
    TMDB_ATTRIBUTION_LOGO_URL: config.tmdbLogo,
  };
  return Object.fromEntries(Object.entries(secrets).filter(([, value]) => value));
};
