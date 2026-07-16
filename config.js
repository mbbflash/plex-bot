const config = {
  prod: {
    token: '7060640707:AAFfkWS-U-dQEeIQpa6i6WdS5ILobDzp1j0',
    log_channel: '-1001155355812',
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
