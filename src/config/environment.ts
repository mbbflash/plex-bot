import type { UserFromGetMe } from 'grammy/types';

/** Configurazione già validata consumata dal resto dell'applicazione. */
export interface Environment {
  token: string;
  logChannel: string;
  polling: boolean;
  botInfo?: UserFromGetMe;
  plex?: PlexEnvironment;
  tmdb?: TmdbEnvironment;
}

export interface PlexEnvironment {
  baseUrl: string;
  token: string;
  machineId: string;
  movieLibraryIds: string[];
  showLibraryIds: string[];
}

export interface GoogleServiceAccount {
  client_email: string;
  private_key: string;
}

export interface TmdbEnvironment {
  apiToken: string;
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

const optionalEnvironmentVariable = (name: string): string | undefined => {
  const value = process.env[name]?.trim();
  return value || undefined;
};

const optionalTmdbEnvironment = (name: string): TmdbEnvironment | undefined => {
  const apiToken = optionalEnvironmentVariable(name);
  return apiToken ? { apiToken } : undefined;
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

const telegramBotInfo = (): UserFromGetMe =>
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

const plexEnvironment = (
  prefix: 'PLEX' | 'PLEX_DEV',
  required: boolean
): PlexEnvironment | undefined => {
  const names = {
    baseUrl: `${prefix}_BASE_URL`,
    token: `${prefix}_TOKEN`,
    machineId: `${prefix}_SERVER_MACHINE_ID`,
    movieLibraryIds: `${prefix}_MOVIE_LIBRARY_IDS`,
    showLibraryIds: `${prefix}_SHOW_LIBRARY_IDS`,
  } as const;
  const values = Object.fromEntries(
    Object.entries(names).map(([key, name]) => [key, process.env[name]])
  ) as Record<keyof typeof names, string | undefined>;
  const present = Object.values(values).filter(Boolean).length;
  if (!required && present === 0) {
    return undefined;
  }
  const missing = Object.entries(names).find(([key]) => !values[key as keyof typeof names]);
  if (missing) {
    throw new Error(`Missing ${missing[1]}. Plex configuration must be provided atomically.`);
  }
  let baseUrl: URL;
  try {
    baseUrl = new URL(values.baseUrl!);
    if (!['http:', 'https:'].includes(baseUrl.protocol)) {
      throw new Error('unsupported protocol');
    }
  } catch {
    throw new Error(`${names.baseUrl} must be a valid HTTP(S) URL.`);
  }
  return {
    baseUrl: baseUrl.toString().replace(/\/$/, ''),
    token: values.token!,
    machineId: values.machineId!,
    movieLibraryIds: parseLibraryIds(names.movieLibraryIds, values.movieLibraryIds!),
    showLibraryIds: parseLibraryIds(names.showLibraryIds, values.showLibraryIds!),
  };
};

const isTelegramBotInfo = (value: unknown): value is UserFromGetMe => {
  const botInfo = value as Partial<UserFromGetMe> | null;
  return (
    typeof botInfo?.id === 'number' &&
    botInfo.is_bot === true &&
    typeof botInfo.first_name === 'string' &&
    typeof botInfo.username === 'string'
  );
};

const environmentConfig = {
  production: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_BOT_TOKEN'),
    botInfo: telegramBotInfo(),
    logChannel: requiredEnvironmentVariable('TELEGRAM_LOG_CHANNEL_ID'),
    polling: false,
    plex: plexEnvironment('PLEX', true),
    tmdb: { apiToken: requiredEnvironmentVariable('TMDB_API_TOKEN') },
  }),
  development: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
    logChannel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
    polling: true,
    plex: plexEnvironment('PLEX_DEV', false),
    tmdb: optionalTmdbEnvironment('TMDB_DEV_API_TOKEN'),
  }),
  googleServiceAccount,
};

export default environmentConfig;
