import type { UserFromGetMe } from 'grammy/types';

/** Configurazione già validata consumata dal resto dell'applicazione. */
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

const isTelegramBotInfo = (value: unknown): value is UserFromGetMe => {
  const botInfo = value as Partial<UserFromGetMe> | null;
  return (
    typeof botInfo?.id === 'number' &&
    botInfo.is_bot === true &&
    typeof botInfo.first_name === 'string' &&
    typeof botInfo.username === 'string'
  );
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
