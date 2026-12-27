import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { maintenancePath, type MaintenanceReport } from '../src/cloudflare/maintenance';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { assert } from './checks';
import { deleteWorkerSecret, setWorkerSecret } from './cloudflare-cli';
import type { Call } from './database-rehearsal';
import type { Target } from './target';

const SECRET = 'MAINTENANCE_SECRET';
const ATTEMPTS = 40;
const RETRY_MS = 3_000;

const problems: Record<string, string> = {
  'not-empty': 'The database already has requests; repeat with --replace to overwrite them',
  'copy-incomplete':
    'The Google Sheets report was not written; wait a minute and repeat; if a worksheet is missing or its columns were changed, delete it and deploy again',
  'backup-off': 'Backups are not configured; see "Alerts and backups" in the guide',
  'backup-failed': 'The Google script did not receive the backup; read the bot logs',
  'invalid-data': 'The bot refused the imported data and went back to the previous database',
};

const caller =
  (url: string, secret: string): Call =>
  async (request) => {
    /* oxlint-disable no-await-in-loop -- un segreto nuovo impiega qualche secondo ad arrivare ovunque */
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(new URL(maintenancePath, url), {
        method: 'POST',
        headers: { 'content-type': 'application/json', [webhookSecretHeader]: secret },
        body: JSON.stringify(request),
        redirect: 'error',
        signal: AbortSignal.timeout(60_000),
      });
      if (response.status !== 401) {
        assert(response.ok || response.status === 409, 'The bot failed; read its logs');
        const report = (await response.json()) as MaintenanceReport;
        assert(report.ok, problems[report.problem ?? ''] ?? 'The operation was refused');
        return report;
      }
      assert(attempt < ATTEMPTS, 'The bot does not accept the maintenance access; try again');
      await wait(RETRY_MS);
    }
    /* oxlint-enable no-await-in-loop */
  };

/** Senza questa prova wrangler creerebbe un Worker vuoto pur di salvare il segreto. */
export const assertPublished = async (url: string, { commands }: Target): Promise<void> => {
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  }).catch(() => undefined);
  assert(response?.status === 401, `Publish the bot first: ${commands.deploy}`);
};

/** Apre l'accesso al database solo per la durata del lavoro. */
export const withMaintenance = async <Value>(
  accountId: string,
  target: Target,
  url: string,
  work: (call: Call) => Promise<Value>
): Promise<Value> => {
  await assertPublished(url, target);
  const secret = randomBytes(32).toString('hex');
  setWorkerSecret(accountId, target.worker, SECRET, secret);
  try {
    return await work(caller(url, secret));
  } finally {
    deleteWorkerSecret(accountId, target.worker, SECRET);
  }
};
