import { verifyAws } from './production-aws-verification';
import { aws, assert, CheckFailure } from './aws-cli';
import type { LambdaConfiguration, Rule, Targets, Webhook } from './production-contracts';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { createDocument } from '../src/infrastructure/google-document';
import { prepareSheets, verifySheets } from './production-sheets';
import { prepareTvSheets, verifyTvSheets, verifyTvProvider } from './production-tv-sheets';
import {
  prepareRecoveryControl,
  SheetRecoveryStateStore,
} from '../src/infrastructure/sheet-recovery-control';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { version } from '../src/domain/app-version';
import { prepareRecoveryPanel } from '../src/infrastructure/sheet-recovery-panel';
import { productionRecoveryPanel, verifyRecoveryPanel } from './production-recovery-panel';
import { withDrainedWriter } from './production-writer';
import { RecoveryPanelFailure } from '../src/bot/recovery-panel-error';
import {
  prepareNotificationArchive,
  verifyNotificationArchive,
} from '../src/infrastructure/notification-archive';
import { prepareUserAccess, verifyUserAccess } from '../src/infrastructure/sheet-user-access';
import { spreadsheetId } from '../src/config/spreadsheet';

const functionName = 'plex-bot-prod-bot';
const telegram = async <Value = unknown>(
  token: string,
  method: string,
  body?: unknown
): Promise<Value> => {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    signal: AbortSignal.timeout(15000),
    ...(body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = (await response.json()) as { ok: boolean; result: unknown };
  assert(response.ok && result.ok, `Telegram ${method} failed`);
  return result.result as Value;
};

const verifyRecoveryClock = (config: LambdaConfiguration, mode: string) => {
  const rule = aws<Rule>('events', 'describe-rule', '--name', 'plex-bot-prod-fast-recovery');
  const targets = aws<Targets>(
    'events',
    'list-targets-by-rule',
    '--rule',
    'plex-bot-prod-fast-recovery'
  ).Targets;
  const arn = config.FunctionArn.replace(
    /:function:[^:]+$/,
    ':function:plex-bot-prod-recovery-clock'
  );
  assert(
    rule.ScheduleExpression === 'rate(1 minute)' &&
      rule.State === (mode === 'fast' ? 'ENABLED' : 'DISABLED') &&
      targets.some((target) => target.Arn === arn),
    'Recovery clock rule does not match persisted mode'
  );
  console.log(JSON.stringify({ recoveryClockVerified: true, recoveryMode: mode }));
};

const verifyAdminMenu = async (token: string, chatId: string, allowedUpdates?: string[]) => {
  const chat = await telegram<{ type: string }>(token, 'getChat', { chat_id: chatId });
  if (chat.type === 'channel') {
    assert(
      !allowedUpdates || allowedUpdates.includes('channel_post'),
      'Webhook excludes admin channel posts'
    );
    console.log(JSON.stringify({ adminCommandAccess: 'channel_posts' }));
    return;
  }
  const scope = { type: chat.type === 'private' ? 'chat' : 'chat_administrators', chat_id: chatId };
  const commands = await telegram<{ command: string }[]>(token, 'getMyCommands', { scope });
  assert(
    ['verifica_avvia', 'verifica_ferma', 'verifica_stato'].every((command) =>
      commands.some((entry) => entry.command === command)
    ),
    'Missing scoped admin recovery menu'
  );
  console.log(JSON.stringify({ adminCommandAccess: scope.type, adminCommandsVerified: true }));
};

const withWriterDrained = (timeout: number, work: () => Promise<void>) =>
  withDrainedWriter(
    timeout,
    (value) => {
      aws(
        'lambda',
        'put-function-concurrency',
        '--function-name',
        functionName,
        '--reserved-concurrent-executions',
        String(value)
      );
    },
    work
  );

const prepare = (doc: GoogleSpreadsheet, timeout: number) =>
  withWriterDrained(timeout, async () => {
    await prepareSheets(doc);
    await prepareNotificationArchive(doc);
    await prepareTvSheets(doc);
    await prepareUserAccess(doc);
    await prepareRecoveryControl(doc);
    await prepareRecoveryPanel(doc);
  });

const verifyBuild = async () => {
  console.log('Verifying deployed build metadata');
  const code = aws<{ Code: { Location: string } }>(
    'lambda',
    'get-function',
    '--function-name',
    functionName
  ).Code;
  const response = await fetch(code.Location, { signal: AbortSignal.timeout(30000) });
  assert(response.ok, 'Could not fetch deployed code');
  const zip = join(mkdtempSync(join(tmpdir(), 'plex-release-')), 'function.zip');
  writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
  const bundle = execFileSync('unzip', ['-p', zip, 'src/index.js'], {
    encoding: 'utf8',
    maxBuffer: 20000000,
  });
  const count = execFileSync('git', ['rev-list', '--count', 'HEAD'], { encoding: 'utf8' }).trim();
  assert(
    bundle.includes(`buildNumber: ${count}`) && bundle.includes(`"${version}"`),
    'Deployed application/build metadata mismatch'
  );
  return Number(count);
};

const synchronizeRecovery = async (
  doc: GoogleSpreadsheet,
  env: Record<string, string>,
  timeout: number
) =>
  withWriterDrained(timeout, async () => {
    const mode = (await new SheetRecoveryStateStore(doc).read()).mode;
    await productionRecoveryPanel(doc, env).sync(mode);
    aws(
      'events',
      'put-rule',
      '--name',
      'plex-bot-prod-fast-recovery',
      '--schedule-expression',
      'rate(1 minute)',
      '--state',
      mode === 'fast' ? 'ENABLED' : 'DISABLED'
    );
    console.log(JSON.stringify({ recoveryModeSynchronized: mode }));
    console.log(JSON.stringify({ recoveryPanelSynchronized: true }));
  });

const productionDocument = (env: Record<string, string>) => {
  const configuredId = process.env.GOOGLE_SPREADSHEET_ID?.trim();
  assert(
    !configuredId || !env.GOOGLE_SPREADSHEET_ID || configuredId === env.GOOGLE_SPREADSHEET_ID,
    'Configured spreadsheet differs from deployed spreadsheet'
  );
  const documentId = spreadsheetId(
    { GOOGLE_SPREADSHEET_ID: configuredId || env.GOOGLE_SPREADSHEET_ID },
    false
  );
  return createDocument(JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON), documentId);
};

const postEmptyUpdate = (endpoint: string, headers: Record<string, string> = {}) =>
  fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ update_id: 0 }),
    signal: AbortSignal.timeout(20000),
  });

const verifyApi = async (endpoint: string, secret: string) => {
  console.log('Verifying API Gateway authentication with message-free updates');
  const anonymous = await postEmptyUpdate(endpoint);
  assert(anonymous.status === 401, 'API accepts updates without the webhook secret');
  const smoke = await postEmptyUpdate(endpoint, { [webhookSecretHeader]: secret });
  const body = (await smoke.json()) as { ok?: boolean };
  assert(smoke.ok && body.ok, 'API smoke failed');
  return smoke.status;
};

const main = async () => {
  const operation = process.argv[2];
  assert(
    ['prepare', 'verify', 'sync-recovery'].includes(operation),
    'Choose prepare, verify or sync-recovery'
  );
  console.log('Reading protected Lambda configuration');
  const config = aws<LambdaConfiguration>(
    'lambda',
    'get-function-configuration',
    '--function-name',
    functionName
  );
  const env = config.Environment.Variables;
  const doc = productionDocument(env);
  if (operation === 'prepare') {
    await prepare(doc, config.Timeout);
    return;
  }
  if (operation === 'sync-recovery') {
    await synchronizeRecovery(doc, env, config.Timeout);
    return;
  }
  const recovery = await new SheetRecoveryStateStore(doc).read();
  const { endpoint, stack, alarmStates } = verifyAws(config);
  verifyRecoveryClock(config, recovery.mode);
  console.log('Verifying operational Sheets');
  verifyTvProvider(env);
  await verifySheets(doc);
  await verifyNotificationArchive(doc);
  await verifyTvSheets(doc);
  await verifyUserAccess(doc);
  console.log('Verifying Telegram webhook and command menu');
  const webhook = await telegram<Webhook>(env.TELEGRAM_BOT_TOKEN, 'getWebhookInfo');
  assert(
    webhook.url.replace(/\/$/, '') === endpoint.replace(/\/$/, ''),
    'Webhook does not match API endpoint'
  );
  const commands = await telegram<{ command: string }[]>(env.TELEGRAM_BOT_TOKEN, 'getMyCommands');
  const names = commands.map((command) => command.command);
  assert(
    names.includes('about') && names.includes('richieste') && !names.includes('crediti'),
    'Unexpected Telegram menu'
  );
  await telegram(env.TELEGRAM_BOT_TOKEN, 'getMe');
  await verifyAdminMenu(
    env.TELEGRAM_BOT_TOKEN,
    env.TELEGRAM_LOG_CHANNEL_ID,
    webhook.allowed_updates
  );
  await withWriterDrained(config.Timeout, () =>
    verifyRecoveryPanel(doc, env, webhook.allowed_updates)
  );
  const count = await verifyBuild();
  const apiStatus = await verifyApi(endpoint, env.TELEGRAM_WEBHOOK_SECRET ?? '');
  console.log(
    JSON.stringify({
      verified: true,
      runtime: config.Runtime,
      concurrency: 1,
      stack,
      schedule: true,
      recoveryMode: recovery.mode,
      alarmStates,
      commands: names,
      webhookPending: webhook.pending_update_count,
      webhookLastErrorDate: webhook.last_error_date ?? null,
      buildNumber: Number(count),
      apiStatus,
    })
  );
};

main().catch((error: unknown) => {
  // Never print raw Google/AWS/Telegram errors: they may contain credentials or request data.
  console.error(
    error instanceof CheckFailure || error instanceof RecoveryPanelFailure
      ? error.message
      : 'Production operation failed. Inspect sanitized progress and retained Sheet backup.'
  );
  process.exitCode = 1;
});
