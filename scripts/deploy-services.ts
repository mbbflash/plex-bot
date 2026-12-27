import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { assert, CheckFailure } from './checks';
import type { DeployConfig } from './deploy-config';
import { readUsage } from '../src/infrastructure/cloudflare-usage';
import { callWatchdog } from '../src/cloudflare/watchdog';
import type { GoogleServiceAccount } from '../src/config/environment';
import { prepareWorksheets } from '../src/infrastructure/sheet-report';

type Open = (account: GoogleServiceAccount, id: string) => GoogleSpreadsheet;

/** Crea le schede mancanti. Senza questo controllo un errore di Google si vedrebbe solo nei log. */
export const checkGoogle = async (config: DeployConfig, open?: Open): Promise<void> => {
  if (!config.google) {
    return;
  }
  const account = JSON.parse(config.google) as { client_email?: string; private_key?: string };
  const { client_email, private_key } = account;
  assert(client_email && private_key, 'GOOGLE_SERVICE_ACCOUNT_JSON is not a service account key');
  try {
    // La libreria Google si carica solo quando la copia è configurata.
    const connect =
      open ?? (await import('../src/infrastructure/google-document.js')).createDocument;
    await prepareWorksheets(connect({ client_email, private_key }, config.spreadsheet));
  } catch {
    // L'errore originale può contenere la richiesta con le credenziali.
    throw new CheckFailure(
      'Google does not open the spreadsheet; enable the Google Sheets API, share it as editor with the client_email of GOOGLE_SERVICE_ACCOUNT_JSON and check GOOGLE_SPREADSHEET_ID'
    );
  }
};

/** Senza questa prova ci si accorgerebbe solo dopo ore che i backup non partono. */
export const checkWatchdog = async (config: DeployConfig, fetcher?: typeof fetch) => {
  if (!config.watchdog) {
    return;
  }
  try {
    await callWatchdog(config.watchdog, { kind: 'ping' }, fetcher);
  } catch {
    throw new CheckFailure(
      'The Google script does not answer; run "setup" in it, deploy it as a web app executed as you with access for anyone, and check WATCHDOG_URL'
    );
  }
};

/** Un token sbagliato si scoprirebbe solo quando l'avviso non arriva. */
export const checkUsage = async (config: DeployConfig, fetcher?: typeof fetch) => {
  if (!config.usage) {
    return;
  }
  try {
    await readUsage(config.usage, Date.now(), fetcher);
  } catch {
    throw new CheckFailure(
      'Cloudflare does not return the usage; create CLOUDFLARE_ANALYTICS_TOKEN with the only permission Account, Account Analytics, Read on this account'
    );
  }
};

export const checkTmdb = async (config: DeployConfig, get: typeof fetch = fetch) => {
  if (!config.tmdbToken) {
    return;
  }
  const signal = AbortSignal.timeout(30_000);
  const api = await get('https://api.themoviedb.org/3/configuration', {
    headers: { authorization: `Bearer ${config.tmdbToken}` },
    signal,
  });
  assert(api.ok, 'TMDB refuses TMDB_READ_ACCESS_TOKEN; use the long API Read Access Token');
  const logo = await get(config.tmdbLogo, { signal });
  assert(
    logo.ok && /^image\/(png|jpeg)/.test(logo.headers.get('content-type') ?? ''),
    'TMDB_ATTRIBUTION_LOGO_URL must open a PNG or JPEG image; Telegram does not accept SVG'
  );
};
