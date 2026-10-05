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
import { version } from '../src/domain/app-version';
import { prepareRecoveryPanel } from '../src/infrastructure/sheet-recovery-panel';
import { productionRecoveryPanel, verifyRecoveryPanel } from './production-recovery-panel';
import { withDrainedWriter } from './production-writer';
import { RecoveryPanelFailure } from '../src/bot/recovery-panel-error';

const functionName = 'plex-bot-prod-bot';
class CheckFailure extends Error {}
const aws = (service: string, ...args: string[]): any => {
  console.log(JSON.stringify({ checking: `${service}.${args[0]}` }));
  try {
    return JSON.parse(
      execFileSync('aws', [service, ...args, '--region', 'eu-central-1', '--output', 'json'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }) || '{}'
    );
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? '');
    const code = stderr.match(/An error occurred \(([A-Za-z0-9]{1,80})\)/)?.[1] ?? 'CLI_ERROR';
    throw new CheckFailure(`AWS ${service}.${args[0]} failed: ${code}`);
  }
};
const assert = (condition: unknown, message: string) => {
  if (!condition) {
    throw new CheckFailure(message);
  }
};
const telegram = async (token: string, method: string, body?: unknown): Promise<any> => {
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
  return result.result;
};

const verifyRecoveryClock = (config: any, mode: string) => {
  const rule = aws('events', 'describe-rule', '--name', 'plex-bot-prod-fast-recovery');
  const targets = aws(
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
      targets.some((target: any) => target.Arn === arn),
    'Recovery clock rule does not match persisted mode'
  );
  console.log(JSON.stringify({ recoveryClockVerified: true, recoveryMode: mode }));
};

const verifyAdminMenu = async (token: string, chatId: string, allowedUpdates?: string[]) => {
  const chat = await telegram(token, 'getChat', { chat_id: chatId });
  if (chat.type === 'channel') {
    assert(
      !allowedUpdates || allowedUpdates.includes('channel_post'),
      'Webhook excludes admin channel posts'
    );
    console.log(JSON.stringify({ adminCommandAccess: 'channel_posts' }));
    return;
  }
  const scope = { type: chat.type === 'private' ? 'chat' : 'chat_administrators', chat_id: chatId };
  const commands = await telegram(token, 'getMyCommands', { scope });
  assert(
    ['verifica_avvia', 'verifica_ferma', 'verifica_stato'].every((command) =>
      commands.some((entry: any) => entry.command === command)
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
    await prepareTvSheets(doc);
    await prepareRecoveryControl(doc);
    await prepareRecoveryPanel(doc);
  });

const verifyAws = (config: any) => {
  assert(
    config.State === 'Active' && config.LastUpdateStatus === 'Successful',
    'Lambda is not active'
  );
  assert(config.Runtime === 'nodejs24.x', 'Unexpected runtime');
  console.log('Verifying AWS stack, concurrency, schedule and alarms');
  const concurrency = aws('lambda', 'get-function-concurrency', '--function-name', functionName);
  assert(concurrency.ReservedConcurrentExecutions === 1, 'Expected reserved concurrency one');
  const stack = aws('cloudformation', 'describe-stacks', '--stack-name', 'plex-bot-prod').Stacks[0];
  assert(['CREATE_COMPLETE', 'UPDATE_COMPLETE'].includes(stack.StackStatus), 'Stack is not ready');
  const endpoint = stack.Outputs.find(
    (output: any) => output.OutputKey === 'ServiceEndpoint'
  )?.OutputValue;
  assert(endpoint, 'Missing API endpoint');
  const resources = aws(
    'cloudformation',
    'list-stack-resources',
    '--stack-name',
    'plex-bot-prod'
  ).StackResourceSummaries;
  const rules = resources.filter((resource: any) => resource.ResourceType === 'AWS::Events::Rule');
  assert(
    rules.some((resource: any) => {
      const name = resource.PhysicalResourceId;
      const rule = aws('events', 'describe-rule', '--name', name);
      const targets = aws('events', 'list-targets-by-rule', '--rule', name).Targets;
      return (
        rule.State === 'ENABLED' &&
        rule.ScheduleExpression === 'rate(30 minutes)' &&
        targets.some((target: any) => target.Arn === config.FunctionArn)
      );
    }),
    'Thirty-minute recovery schedule is not enabled'
  );
  const alarms = resources.filter(
    (resource: any) => resource.ResourceType === 'AWS::CloudWatch::Alarm'
  );
  assert(alarms.length === 2, 'Missing delivery alarms');
  const alarmStates = aws(
    'cloudwatch',
    'describe-alarms',
    '--alarm-names',
    ...alarms.map((alarm: any) => alarm.PhysicalResourceId)
  ).MetricAlarms;
  console.log(
    JSON.stringify({
      alarmStates: alarmStates.map((alarm: any) => ({
        name: alarm.AlarmName,
        state: alarm.StateValue,
      })),
    })
  );
  assert(
    alarmStates.length === 2 && alarmStates.every((alarm: any) => alarm.StateValue !== 'ALARM'),
    'Delivery alarm active'
  );
  return {
    endpoint,
    stack: stack.StackStatus,
    alarmStates: alarmStates.map((alarm: any) => alarm.StateValue),
  };
};

const verifyBuild = async () => {
  console.log('Verifying deployed build metadata');
  const code = aws('lambda', 'get-function', '--function-name', functionName).Code;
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

const main = async () => {
  const operation = process.argv[2];
  assert(
    ['prepare', 'verify', 'sync-recovery'].includes(operation),
    'Choose prepare, verify or sync-recovery'
  );
  console.log('Reading protected Lambda configuration');
  const config = aws('lambda', 'get-function-configuration', '--function-name', functionName);
  const env = config.Environment.Variables;
  const doc = createDocument(JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON));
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
  await verifyTvSheets(doc);
  console.log('Verifying Telegram webhook and command menu');
  const webhook = await telegram(env.TELEGRAM_BOT_TOKEN, 'getWebhookInfo');
  assert(
    webhook.url.replace(/\/$/, '') === endpoint.replace(/\/$/, ''),
    'Webhook does not match API endpoint'
  );
  const commands = await telegram(env.TELEGRAM_BOT_TOKEN, 'getMyCommands');
  const names = commands.map((command: any) => command.command);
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
  console.log('Verifying API Gateway with a message-free update');
  const smoke = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ update_id: 0 }),
    signal: AbortSignal.timeout(20000),
  });
  const smokeBody = (await smoke.json()) as { ok?: boolean };
  assert(smoke.ok && smokeBody.ok, 'API smoke failed');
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
      apiStatus: smoke.status,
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
