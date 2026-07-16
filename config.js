const config = {
  prod: {
    token: 'REMOVED_TELEGRAM_TOKEN',
    log_channel: '-1000000000001',
    polling: false,
  },
  time_format: 'DD MMMM YYYY @ HH:mm',
  ok: {
    statusCode: 200,
    headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': true },
    body: JSON.stringify({ ok: true }),
  },
};

const requiredEnvironmentVariable = (name) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name}. Copy .env.example to .env and provide a value.`);
  }
  return value;
};

config.development = () => ({
  token: requiredEnvironmentVariable('TELEGRAM_DEV_BOT_TOKEN'),
  log_channel: requiredEnvironmentVariable('TELEGRAM_DEV_LOG_CHANNEL_ID'),
  polling: true,
});

module.exports = config;
