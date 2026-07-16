const config = {
  prod: {
    token: '613290548:AAER2uu65NiJqYcfDKnnwjDFRn1VAc7Ubco',
    log_channel: '-1001155355812',
    polling: false,
  },
  dev: {
    token: '1121972042:AAEdmu4egEG1wao_QCPgIGKTqxYNzW65FNQ',
    log_channel: '-1001324355588',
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
