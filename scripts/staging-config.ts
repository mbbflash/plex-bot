import { randomBytes } from 'node:crypto';
import type { UserFromGetMe } from 'grammy/types';
import { parseDonationUrl } from '../src/domain/donation-url';
import { assert } from './aws-cli';

export const stackName = 'plex-bot-staging';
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

export const stagingConfig = (values: Values) => {
  const value = (name: string) => values[name]?.trim() ?? '';
  for (const name of ['AWS_ACCOUNT_ID', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_LOG_CHANNEL_ID']) {
    assert(value(name), `Missing ${name} in .env.staging`);
  }
  assert(/^\d{12}$/.test(value('AWS_ACCOUNT_ID')), 'AWS_ACCOUNT_ID must have 12 digits');
  assert(
    Boolean(value('GOOGLE_SERVICE_ACCOUNT_JSON')) === Boolean(value('GOOGLE_SPREADSHEET_ID')),
    'Set both Google values, or leave both empty to skip the Sheets copy'
  );
  const plex = [...plexNames, 'PLEX_BASE_URL'].filter((name) => value(name));
  assert(
    !plex.length || plexNames.every((name) => value(name)),
    'Set all Plex values, or leave them empty to skip Plex checks'
  );
  const google = value('GOOGLE_SERVICE_ACCOUNT_JSON');
  return {
    accountId: value('AWS_ACCOUNT_ID'),
    token: value('TELEGRAM_BOT_TOKEN'),
    logChannel: value('TELEGRAM_LOG_CHANNEL_ID'),
    // Nuovo a ogni rilascio e registrato subito dopo su Telegram: non serve conservarlo.
    webhookSecret: randomBytes(32).toString('hex'),
    google: google && compactJson('GOOGLE_SERVICE_ACCOUNT_JSON', google),
    spreadsheet: value('GOOGLE_SPREADSHEET_ID'),
    plexBaseUrl: value('PLEX_BASE_URL'),
    plexToken: value('PLEX_TOKEN'),
    plexMachineId: value('PLEX_SERVER_MACHINE_ID'),
    plexMovies: value('PLEX_MOVIE_LIBRARY_IDS'),
    plexShows: value('PLEX_SHOW_LIBRARY_IDS'),
    donationUrl: parseDonationUrl(value('DONATION_URL')) ?? '',
  };
};
export type StagingConfig = ReturnType<typeof stagingConfig>;

/** AWS rifiuta più di 4 KB di variabili; meglio dirlo prima di creare qualcosa. */
const ENVIRONMENT_LIMIT = 4096;

export const stackParameters = (
  config: StagingConfig,
  me: UserFromGetMe,
  concurrencyQuota: number
): string[] => {
  const { id, is_bot, first_name, username } = me;
  const parameters = {
    Name: stackName,
    Stage: 'staging',
    CapacityUnits: '5',
    // AWS pretende che restino almeno 10 esecuzioni libere: un account nuovo ne ha 10 in tutto.
    ReservedConcurrency: concurrencyQuota > 10 ? '1' : '',
    TelegramBotToken: config.token,
    TelegramBotInfo: JSON.stringify({ id, is_bot, first_name, username }),
    TelegramLogChannel: config.logChannel,
    TelegramWebhookSecret: config.webhookSecret,
    GoogleServiceAccount: config.google,
    GoogleSpreadsheet: config.spreadsheet,
    PlexBaseUrl: config.plexBaseUrl,
    PlexToken: config.plexToken,
    PlexServerMachineId: config.plexMachineId,
    PlexMovieLibraryIds: config.plexMovies,
    PlexShowLibraryIds: config.plexShows,
    DonationUrl: config.donationUrl,
  };
  const size = Buffer.byteLength(Object.values(parameters).join(''));
  assert(size < ENVIRONMENT_LIMIT - 500, 'The configuration exceeds the 4 KB Lambda limit');
  return Object.entries(parameters).map(([key, value]) => `${key}=${value}`);
};
