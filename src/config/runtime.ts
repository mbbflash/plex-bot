import { config as loadDotenv } from 'dotenv';
import environmentConfig from './environment';

const isDevelopment = process.argv.slice(2)[0] === 'dev';

if (isDevelopment) {
  loadDotenv();
}

export const runtimeEnvironment = isDevelopment
  ? environmentConfig.development()
  : environmentConfig.production();

export const timeFormat = 'DD MMMM YYYY @ HH:mm';

export const lambdaOkResponse = {
  statusCode: 200,
  headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': true },
  body: JSON.stringify({ ok: true }),
};
