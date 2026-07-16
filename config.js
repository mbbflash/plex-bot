const config = {
  prod: {
    token: 'REMOVED_TELEGRAM_TOKEN',
    log_channel: '-1000000000001',
    polling: false,
  },
  dev: {
    token: 'REMOVED_TELEGRAM_TOKEN',
    log_channel: '-1000000000001',
    polling: true,
  },
  time_format: 'DD MMMM YYYY @ HH:mm',
  ok: {
    statusCode: 200,
    headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': true },
    body: JSON.stringify({ ok: true }),
  },
};

module.exports = config;
