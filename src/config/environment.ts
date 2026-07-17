import type { UserFromGetMe } from 'grammy/types';

export interface Environment {
  token: string;
  logChannel: string;
  polling: boolean;
  botInfo?: UserFromGetMe;
  plex?: PlexEnvironment;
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

const requiredEnvironmentVariable = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Copy .env.example to .env and provide a value.`);
  }
  return value;
};

const googleServiceAccount = (): GoogleServiceAccount => {
  const variableName = 'GOOGLE_SERVICE_ACCOUNT_JSON';
  const value = requiredEnvironmentVariable(variableName);

  try {
    const credentials = JSON.parse(value) as Partial<GoogleServiceAccount>;
    if (!credentials.client_email || !credentials.private_key) {
      throw new Error('missing required fields');
    }
    return credentials as GoogleServiceAccount;
  } catch {
    throw new Error(`${variableName} must be valid JSON with client_email and private_key fields.`);
  }
};

const telegramBotInfo = (): UserFromGetMe => {
  const variableName = 'TELEGRAM_BOT_INFO_JSON';
  const value = requiredEnvironmentVariable(variableName);

  try {
    const botInfo = JSON.parse(value) as Partial<UserFromGetMe>;
    if (
      typeof botInfo.id !== 'number' ||
      botInfo.is_bot !== true ||
      typeof botInfo.first_name !== 'string' ||
      typeof botInfo.username !== 'string'
    ) {
      throw new Error('missing required fields');
    }
    return botInfo as UserFromGetMe;
  } catch {
    throw new Error(`${variableName} must be valid Telegram getMe result JSON.`);
  }
};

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

const environmentConfig = {
  production: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_BOT_TOKEN'),
    botInfo: telegramBotInfo(),
    logChannel: requiredEnvironmentVariable('TELEGRAM_LOG_CHANNEL_ID'),
    polling: false,
    plex: plexEnvironment('PLEX', true),
  }),
  development: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
    logChannel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
    polling: true,
    plex: plexEnvironment('PLEX_DEV', false),
  }),
  googleServiceAccount,
};

export default environmentConfig;
