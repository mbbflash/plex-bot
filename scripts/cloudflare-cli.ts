import { spawn, spawnSync } from 'node:child_process';
import { assert } from './aws-cli';

export const wranglerVersion = '4.177.0';
export const cloudflareConfig = 'infra/wrangler.jsonc';

/** Passa da `node npm-cli.js`: su Windows npx è un file .cmd, che Node non avvia senza una shell. */
export const wranglerCommand = (args: string[], npmCli = process.env.npm_execpath) => {
  assert(npmCli, 'Start this command with "npm run"');
  return [npmCli, 'exec', '--yes', '--', `wrangler@${wranglerVersion}`, ...args];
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
  const login = `npx wrangler@${wranglerVersion} login`;
  assert(identity.accounts?.length, `Cloudflare is not signed in; run: ${login}`);
  const account = identity.accounts.find(({ id }) => id === accountId);
  assert(
    account,
    `Cloudflare is signed in to a different account than CLOUDFLARE_ACCOUNT_ID; run: npx wrangler@${wranglerVersion} logout, then ${login}`
  );
  return account.name;
};

export const signedInAccount = (accountId: string): string => {
  const { stdout } = spawnSync(process.execPath, wranglerCommand(['whoami', '--json']), {
    encoding: 'utf8',
    // Qui l'account non va imposto: wrangler deve dire quali vede davvero.
    env: { ...process.env, ...quiet },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return matchingAccount(stdout ?? '', accountId);
};

/** Interattivo: al primo rilascio Cloudflare chiede di scegliere il sottodominio workers.dev. */
export const deployWorker = (accountId: string, secretsFile: string, outputFile: string) => {
  const args = ['deploy', '--config', cloudflareConfig, '--secrets-file', secretsFile];
  const { status } = spawnSync(process.execPath, wranglerCommand(args), {
    env: environment(accountId, { WRANGLER_OUTPUT_FILE_PATH: outputFile }),
    stdio: 'inherit',
  });
  assert(status === 0, 'Cloudflare refused the deployment; the reason is printed above');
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
    `Close the maintenance access by hand; run: npx wrangler@${wranglerVersion} secret delete ${name} --name ${worker}`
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
    stdio: ['ignore', 'pipe', 'inherit'],
  });
