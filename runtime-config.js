const isDevelopment = process.argv.slice(2)[0] === 'dev';

if (isDevelopment) {
  require('dotenv').config();
}

const config = require('./config');
const environment = isDevelopment ? config.development() : config.prod;

module.exports = {
  ...environment,
  timeFormat: config.time_format,
};
