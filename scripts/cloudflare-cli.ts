import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { assert } from './checks';

const wrangler = resolve(__dirname, '../node_modules/wrangler/bin/wrangler.js');

/**
 * La copia installata con `npm ci`, quindi quella verificata da package-lock.json. Si avvia con
 * Node perché su Windows npx è un file .cmd, che Node non esegue senza una shell.
 */
export const wranglerCommand = (args: string[], cli = wrangler) => {
  assert(existsSync(cli), 'Wrangler is not installed; run: npm ci');
  return [cli, ...args];
};

const quiet = { WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' };

/** Obbliga wrangler a usare l'account dichiarato anche se chi rilascia ne vede più di uno. */
const environment = (accountId: string, extra: Record<string, string> = {}) => ({
  ...process.env,
  ...quiet,
  CLOUDFLARE_ACCOUNT_ID: accountId,
  ...extra,
});

interface Identity {
  loggedIn?: boolean;
  accounts?: { id: string; name: string }[];
}

/** Nome dell'account dichiarato, solo se la CLI ha davvero effettuato l'accesso a quello. */
export const matchingAccount = (output: string, accountId: string): string => {
  let identity: Identity = {};
  try {
    identity = JSON.parse(output.slice(output.indexOf('{'))) as Identity;
  } catch {
    // Senza accesso alcune versioni non stampano JSON: vale come accesso mancante.
  }
  const login = 'npx wrangler login';
  assert(identity.accounts?.length, `Cloudflare is not signed in; run: ${login}`);
  const account = identity.accounts.find(({ id }) => id === accountId);
  assert(
    account,
    `Cloudflare is signed in to a different account than CLOUDFLARE_ACCOUNT_ID; run: npx wrangler logout, then ${login}`
  );
  return account.name;
};

export const signedInAccount = (accountId: string): string => {
  // Un token limitato a un Worker può non vedere l'account; Cloudflare rifiuta quello sbagliato.
  if (process.env.CLOUDFLARE_API_TOKEN) {
    return 'the one of CLOUDFLARE_API_TOKEN';
  }
  const { stdout } = spawnSync(process.execPath, wranglerCommand(['whoami', '--json']), {
    encoding: 'utf8',
    // Qui l'account non va imposto: wrangler deve dire quali vede davvero.
    env: { ...process.env, ...quiet },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return matchingAccount(stdout ?? '', accountId);
};

/** Le intestazioni per l'API di Cloudflare; il valore resta in memoria e non si stampa mai. */
export const authorizationHeaders = (output: string): Record<string, string> => {
  let access: { token?: string; key?: string; email?: string } = {};
  try {
    access = JSON.parse(output.slice(output.indexOf('{'))) as typeof access;
  } catch {
    // Il testo non va mostrato: potrebbe contenere una parte della credenziale.
  }
  if (access.key && access.email) {
    return { 'X-Auth-Key': access.key, 'X-Auth-Email': access.email };
  }
  assert(access.token, 'Cloudflare is not signed in; run: npx wrangler login');
  return { Authorization: `Bearer ${access.token}` };
};

/** Il Worker risponde con un oggetto, l'account con il solo nome. */
interface Answer {
  subdomain?: string | { url?: string };
}

/** L'indirizzo che il Worker ha davvero in questo account, chiesto a Cloudflare. */
export const workerUrl = async (accountId: string, worker: string): Promise<string> => {
  const { stdout } = spawnSync(process.execPath, wranglerCommand(['auth', 'token', '--json']), {
    encoding: 'utf8',
    env: { ...process.env, ...quiet },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const headers = authorizationHeaders(stdout ?? '');
  const ask = async (path: string) => {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/${path}`,
      { headers, redirect: 'error', signal: AbortSignal.timeout(15_000) }
    );
    const body = (await response.json().catch(() => ({}))) as { result?: Answer };
    return response.ok ? body.result : undefined;
  };
  // Un token limitato a un Worker vede solo quello; l'account serve quando manca l'indirizzo.
  const own = (await ask(`workers/${worker}`))?.subdomain;
  const url = typeof own === 'object' ? (own.url ?? '').replace(/\/$/, '') : '';
  if (new RegExp(`^https://${worker}\\.[a-z0-9-]+\\.workers\\.dev$`).test(url)) {
    return url;
  }
  const subdomain = (await ask('subdomain'))?.subdomain;
  assert(
    typeof subdomain === 'string' && /^[a-z0-9-]+$/.test(subdomain),
    'Cloudflare did not return the workers.dev address of the bot'
  );
  return `https://${worker}.${subdomain}.workers.dev`;
};

/** I soli numeri degli errori di Cloudflare: il resto del testo può contenere indirizzi. */
export const errorCodes = (output: string): string =>
  [...new Set([...output.matchAll(/\[code: (\d{1,6})\]/g)].map(([, code]) => `code ${code}`))].join(
    ', '
  ) || 'without a code';

/** Interattivo: al primo rilascio Cloudflare chiede di scegliere il sottodominio workers.dev. */
export const deployWorker = (
  accountId: string,
  config: string,
  {
    secretsFile,
    outputFile,
    defines,
    assets,
  }: { secretsFile: string; outputFile: string; defines: string[]; assets?: string }
) => {
  const args = ['deploy', '--config', config, '--secrets-file', secretsFile, ...defines];
  if (assets) {
    args.push('--assets', assets);
  }
  const { status, stdout, stderr } = spawnSync(process.execPath, wranglerCommand(args), {
    encoding: 'utf8',
    env: environment(accountId, { WRANGLER_OUTPUT_FILE_PATH: outputFile }),
    // I log di GitHub sono pubblici e wrangler stampa indirizzi e nomi dei file.
    stdio: process.env.GITHUB_ACTIONS ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  assert(
    status === 0,
    process.env.GITHUB_ACTIONS
      ? `Cloudflare refused the deployment, ${errorCodes(`${stdout}${stderr}`)}; publish from a computer to read the whole reason`
      : 'Cloudflare refused the deployment; the reason is printed above'
  );
};

/** Il valore passa dallo standard input: non compare nella riga di comando né a schermo. */
export const setWorkerSecret = (accountId: string, worker: string, name: string, value: string) => {
  const { status } = spawnSync(
    process.execPath,
    wranglerCommand(['secret', 'put', name, '--name', worker]),
    { env: environment(accountId), input: value, stdio: ['pipe', 'ignore', 'inherit'] }
  );
  assert(status === 0, `Cloudflare refused the ${name} secret; the reason is printed above`);
};

/** Senza un terminale interattivo wrangler non chiede conferma. */
export const deleteWorkerSecret = (accountId: string, worker: string, name: string) => {
  const { status } = spawnSync(
    process.execPath,
    wranglerCommand(['secret', 'delete', name, '--name', worker]),
    { env: environment(accountId), stdio: ['ignore', 'ignore', 'inherit'] }
  );
  assert(
    status === 0,
    `Cloudflare did not delete the ${name} secret; run: npx wrangler secret delete ${name} --name ${worker}`
  );
};

/** Wrangler scrive un oggetto JSON per riga; l'indirizzo pubblico è nella riga `deploy`. */
export const deployedUrl = (output: string): string => {
  const url = output
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as { type: string; targets?: string[] })
    .filter(({ type }) => type === 'deploy')
    .flatMap(({ targets }) => targets ?? [])
    .find((target) => /^https:\/\/[^/]+\.workers\.dev\/?$/.test(target));
  assert(url, 'Cloudflare did not return a workers.dev address');
  return url;
};

export const tailWorker = (accountId: string, name: string) =>
  spawn(process.execPath, wranglerCommand(['tail', name, '--format', 'json']), {
    env: environment(accountId),
    stdio: ['ignore', 'pipe', process.env.GITHUB_ACTIONS ? 'ignore' : 'inherit'],
  });
