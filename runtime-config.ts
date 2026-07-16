import { config as loadDotenv } from 'dotenv';
import config from './config';

const isDevelopment = process.argv.slice(2)[0] === 'dev';

if (isDevelopment) {
  loadDotenv();
}

const environment = isDevelopment ? config.development() : config.prod;

export const { token, log_channel, polling } = environment;
export const timeFormat = config.time_format;
export const ok = config.ok;
