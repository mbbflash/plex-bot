export interface Environment {
  token: string;
  logChannel: string;
  polling: boolean;
}

const requiredEnvironmentVariable = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Copy .env.example to .env and provide a value.`);
  }
  return value;
};

const environmentConfig = {
  prod: {
    token: '7060640707:AAFfkWS-U-dQEeIQpa6i6WdS5ILobDzp1j0',
    logChannel: '-1001155355812',
    polling: false,
  } satisfies Environment,
  development: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
    logChannel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
    polling: true,
  }),
};

export default environmentConfig;
