import type { UserFromGetMe } from 'grammy/types';

export interface Environment {
  token: string;
  logChannel: string;
  polling: boolean;
  botInfo?: UserFromGetMe;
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

const environmentConfig = {
  production: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_BOT_TOKEN'),
    botInfo: telegramBotInfo(),
    logChannel: requiredEnvironmentVariable('TELEGRAM_LOG_CHANNEL_ID'),
    polling: false,
  }),
  development: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
    logChannel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
    polling: true,
  }),
  googleServiceAccount,
};

export default environmentConfig;
