import { config as loadDotenv } from 'dotenv';
import environmentConfig from './environment';

// Solo il comando locale passa `dev`; in Lambda le variabili arrivano dall'ambiente AWS.
const isDevelopment = process.argv[2] === 'dev';

if (isDevelopment) {
  loadDotenv();
}

export const runtimeEnvironment = isDevelopment
  ? environmentConfig.development()
  : environmentConfig.production();

export const timeFormat = 'DD MMMM YYYY @ HH:mm';

/** Risposta costante restituita ad API Gateway dopo ogni update gestito. */
export const lambdaOkResponse = {
  statusCode: 200,
  headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': true },
  body: JSON.stringify({ ok: true }),
};
