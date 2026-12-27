import { setTimeout as wait } from 'node:timers/promises';
import { Bot } from 'grammy';
import { assert } from './checks';
import { workerUrl } from './cloudflare-cli';
import { reportFailure } from './deploy-telegram';
import { summarize } from './job-summary';
import { logLine, watchLogs } from './log-watch';
import { production } from './target';

/** Più di mezz'ora: comprende sempre un giro completo dei lavori periodici. */
const WATCH_MS = 32 * 60_000;

/** Guarda il bot vero dopo una pubblicazione. Legge soltanto e non scrive a nessuno. */
export const checkProduction = async (
  values = process.env,
  watchMs = WATCH_MS,
  settleMs?: number
): Promise<void> => {
  const { CLOUDFLARE_ACCOUNT_ID: account, TELEGRAM_BOT_TOKEN: token } = values;
  assert(account && token, 'Missing CLOUDFLARE_ACCOUNT_ID or TELEGRAM_BOT_TOKEN');
  const started = Date.now() / 1000;
  const stop = await watchLogs(account, production.worker, settleMs);
  await wait(watchMs);
  const logs = await stop();
  const { url = '', last_error_date = 0 } = await new Bot(token).api.getWebhookInfo();
  const connected = url.replace(/\/$/, '') === (await workerUrl(account, production.worker));
  const delivered = last_error_date < started;
  const passed = connected && delivered && logs.complete && !logs.errors;
  summarize([
    `## ${passed ? '✅ Bot vero a posto' : '❌ Bot vero da guardare'}`,
    '',
    `- ${connected ? '✅ Telegram è collegato' : '❌ Telegram non è collegato'} a questo bot`,
    `- ${delivered ? '✅ Nessun messaggio rifiutato' : '❌ Telegram non è riuscito a consegnare un messaggio'}`,
    `- ${logLine(logs)}`,
  ]);
  assert(passed, 'Production is published but needs a look; the summary of this run says why');
};

if (require.main === module) {
  checkProduction().catch(reportFailure);
}
