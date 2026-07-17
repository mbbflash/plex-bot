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
    token: 'REMOVED_TELEGRAM_TOKEN',
    logChannel: '-1000000000001',
    polling: false,
  } satisfies Environment,
  development: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
    logChannel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
    polling: true,
  }),
};

export default environmentConfig;
