import type { BotFullInfo } from 'grammy/types';
import { parseContacts, type Contacts } from '../domain/contact-url';
import { parseDonationUrl } from '../domain/donation-url';
import { parseRecap, type RecapSettings } from './recap';
import { validWebhookSecret } from '../domain/webhook-secret';

/** Configurazione già validata consumata dal resto dell'applicazione. */
export interface Environment {
  token: string;
  logChannel: string;
  botInfo?: BotFullInfo;
  /** Assente solo in locale, dove il polling non espone alcun endpoint. */
  webhookSecret?: string;
  plex?: PlexEnvironment;
  /** Assente quando chi gestisce il bot non raccoglie donazioni. */
  donationUrl?: string;
  /** Persone a cui l'utente può scrivere; senza, i testi non danno link. */
  contacts?: Contacts;
  /** Attiva il percorso di richiesta semplificato. */
  simpleFlow: boolean;
  /** Recap delle novità; assente finché non è indicato il suo canale. */
  recap?: RecapSettings;
  /** Nome mostrato nel canale quando due bot di staging lo condividono. */
  label?: string;
}

export interface PlexEnvironment {
  baseUrl?: string;
  token: string;
  discoveryToken: string;
  allowRelay: boolean;
  machineId: string;
  movieLibraryIds: string[];
  showLibraryIds: string[];
}

export interface GoogleServiceAccount {
  client_email: string;
  private_key: string;
}

/** Legge una variabile obbligatoria e produce subito un errore utile se manca. */
const requiredEnvironmentVariable = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Copy .env.example to .env and provide a value.`);
  }
  return value;
};

/** Centralizza parsing e messaggi d'errore delle configurazioni JSON. */
const jsonEnvironmentVariable = <Value>(
  name: string,
  isValid: (value: unknown) => value is Value,
  errorMessage: string
): Value => {
  const serializedValue = requiredEnvironmentVariable(name);

  try {
    const value: unknown = JSON.parse(serializedValue);
    if (isValid(value)) {
      return value;
    }
  } catch {
    // Il dettaglio del parser non aiuta chi configura il bot: mostriamo il formato atteso.
  }

  throw new Error(`${name} ${errorMessage}`);
};

const isGoogleServiceAccount = (value: unknown): value is GoogleServiceAccount => {
  const credentials = value as Partial<GoogleServiceAccount> | null;
  return Boolean(credentials?.client_email && credentials.private_key);
};

const googleServiceAccount = (): GoogleServiceAccount =>
  jsonEnvironmentVariable(
    'GOOGLE_SERVICE_ACCOUNT_JSON',
    isGoogleServiceAccount,
    'must be valid JSON with client_email and private_key fields.'
  );

const telegramBotInfo = (): BotFullInfo =>
  jsonEnvironmentVariable(
    'TELEGRAM_BOT_INFO_JSON',
    isTelegramBotInfo,
    'must be valid Telegram getMe result JSON.'
  );

const parseLibraryIds = (name: string, value: string): string[] => {
  const ids = value.split(',').map((id) => id.trim());
  if (ids.length === 0 || ids.some((id) => !/^\d+$/.test(id))) {
    throw new Error(`${name} must be a non-empty comma-separated list of numeric section IDs.`);
  }
  return [...new Set(ids)];
};

const optionalBoolean = (name: string, value?: string): boolean => {
  if (!value) {
    return false;
  }
  if (!['true', 'false'].includes(value.toLowerCase())) {
    throw new Error(`${name} must be true or false.`);
  }
  return value.toLowerCase() === 'true';
};

const plexEnvironment = (
  prefix: 'PLEX' | 'PLEX_DEV',
  required: boolean
): PlexEnvironment | undefined => {
  const names = {
    baseUrl: `${prefix}_BASE_URL`,
    token: `${prefix}_TOKEN`,
    discoveryToken: `${prefix}_DISCOVERY_TOKEN`,
    allowRelay: `${prefix}_ALLOW_RELAY`,
    machineId: `${prefix}_SERVER_MACHINE_ID`,
    movieLibraryIds: `${prefix}_MOVIE_LIBRARY_IDS`,
    showLibraryIds: `${prefix}_SHOW_LIBRARY_IDS`,
  } as const;
  const values = Object.fromEntries(
    Object.entries(names).map(([key, name]) => [key, process.env[name]])
  ) as Record<keyof typeof names, string | undefined>;
  const present = Object.values(values).filter((value) => value?.trim()).length;
  if (!required && present === 0) {
    return undefined;
  }
  const requiredKeys = ['token', 'machineId', 'movieLibraryIds', 'showLibraryIds'] as const;
  const missing = requiredKeys.find((key) => !values[key]);
  if (missing) {
    throw new Error(`Missing ${names[missing]}. Plex configuration must be provided atomically.`);
  }
  let baseUrl: string | undefined;
  if (values.baseUrl) {
    try {
      const parsed = new URL(values.baseUrl);
      // Il token viaggia in ogni richiesta: in chiaro solo verso questo stesso computer.
      const local =
        prefix === 'PLEX_DEV' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
      if (
        !(parsed.protocol === 'https:' || (local && parsed.protocol === 'http:')) ||
        parsed.username ||
        parsed.password
      ) {
        throw new Error('unsupported protocol');
      }
      baseUrl = parsed.toString().replace(/\/$/, '');
    } catch {
      throw new Error(`${names.baseUrl} must be a valid HTTPS URL.`);
    }
  }
  return {
    baseUrl,
    token: values.token!,
    discoveryToken: values.discoveryToken?.trim() || values.token!,
    allowRelay: optionalBoolean(names.allowRelay, values.allowRelay),
    machineId: values.machineId!,
    movieLibraryIds: parseLibraryIds(names.movieLibraryIds, values.movieLibraryIds!),
    showLibraryIds: parseLibraryIds(names.showLibraryIds, values.showLibraryIds!),
  };
};

const isTelegramBotInfo = (value: unknown): value is BotFullInfo => {
  const botInfo = value as Partial<BotFullInfo> | null;
  return (
    typeof botInfo?.id === 'number' &&
    botInfo.is_bot === true &&
    typeof botInfo.first_name === 'string' &&
    typeof botInfo.username === 'string'
  );
};

const webhookSecret = (): string => {
  const value = requiredEnvironmentVariable('TELEGRAM_WEBHOOK_SECRET');
  if (!validWebhookSecret(value)) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET must be 32-256 characters among A-Z a-z 0-9 _ -');
  }
  return value;
};

/** Il rilascio ha già controllato questi valori; se cambiano a mano, si spegne solo il recap. */
const recapSettings = (): RecapSettings | undefined => {
  try {
    return parseRecap(process.env);
  } catch (error) {
    console.error(`Recap off: ${(error as Error).message}`);
    return undefined;
  }
};

const environmentConfig = {
  production: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_BOT_TOKEN'),
    botInfo: telegramBotInfo(),
    logChannel: requiredEnvironmentVariable('TELEGRAM_LOG_CHANNEL_ID'),
    webhookSecret: webhookSecret(),
    label: process.env.BOT_LABEL?.trim() || undefined,
    // In staging si può provare il bot anche senza dargli accesso al server Plex.
    plex: plexEnvironment('PLEX', process.env.BOT_STAGE !== 'staging'),
    donationUrl: parseDonationUrl(process.env.DONATION_URL),
    contacts: parseContacts(process.env),
    simpleFlow: optionalBoolean('SIMPLE_FLOW_ENABLED', process.env.SIMPLE_FLOW_ENABLED),
    recap: recapSettings(),
  }),
  development: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
    logChannel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
    plex: plexEnvironment('PLEX_DEV', false),
    donationUrl: parseDonationUrl(process.env.DONATION_URL),
    contacts: parseContacts(process.env),
    simpleFlow: optionalBoolean('SIMPLE_FLOW_ENABLED', process.env.SIMPLE_FLOW_ENABLED),
  }),
  googleServiceAccount,
};

export default environmentConfig;
