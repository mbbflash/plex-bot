export interface Environment {
  token: string;
  log_channel: string;
  polling: boolean;
}

const requiredEnvironmentVariable = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Copy .env.example to .env and provide a value.`);
  }
  return value;
};

const config = {
  prod: {
    token: 'REMOVED_TELEGRAM_TOKEN',
    log_channel: '-1000000000001',
    polling: false,
  } satisfies Environment,
  time_format: 'DD MMMM YYYY @ HH:mm',
  ok: {
    statusCode: 200,
    headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': true },
    body: JSON.stringify({ ok: true }),
  },
  development: (): Environment => ({
    token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
    log_channel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
    polling: true,
  }),
};

export default config;
