import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'dotenv';
import { Bot, GrammyError, type Api } from 'grammy';
import { registerAdminCommands, registerTelegramCommands } from '../src/bot/commands';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { assert, aws, awsText, CheckFailure } from './aws-cli';
import type { Stacks } from './production-contracts';
import { stackName, stackParameters, stagingConfig, type StagingConfig } from './staging-config';
import { packageBot } from './staging-package';

const botFunction = `${stackName}-bot`;

const currentStack = () => {
  try {
    return aws<Stacks>('cloudformation', 'describe-stacks', '--stack-name', stackName).Stacks[0];
  } catch (error) {
    // CloudFormation risponde ValidationError quando lo stack non esiste ancora.
    if (error instanceof CheckFailure && error.message.endsWith('ValidationError')) {
      return undefined;
    }
    throw error;
  }
};
const stackUrl = (stack: ReturnType<typeof currentStack>) =>
  stack?.Outputs?.find((output) => output.OutputKey === 'Url')?.OutputValue;

/** Un bot già collegato altrove potrebbe essere quello live: spostarlo lo spegnerebbe. */
const assertFreeBot = async (api: Api, ownUrl?: string) => {
  const { url } = await api.getWebhookInfo();
  assert(
    !url || url === ownUrl || process.argv.includes('--take-over-webhook'),
    'This Telegram bot is already connected to another server. If it is certainly the staging bot, repeat with --take-over-webhook'
  );
};

const printFailures = () => {
  const { StackEvents: events } = aws<{
    StackEvents: {
      LogicalResourceId: string;
      ResourceStatus: string;
      ResourceStatusReason?: string;
    }[];
  }>('cloudformation', 'describe-stack-events', '--stack-name', stackName);
  events
    .filter((event) => event.ResourceStatus.endsWith('_FAILED'))
    .slice(0, 5)
    .forEach((event) =>
      console.error(`${event.LogicalResourceId}: ${event.ResourceStatusReason ?? 'unknown'}`)
    );
};

const deployStack = (parameters: string[], directory: string) => {
  if (currentStack()?.StackStatus === 'ROLLBACK_COMPLETE') {
    // Resta così solo una prima creazione fallita: è vuota e AWS non permette di aggiornarla.
    awsText('cloudformation', 'delete-stack', '--stack-name', stackName);
    awsText('cloudformation', 'wait', 'stack-delete-complete', '--stack-name', stackName);
  }
  const file = join(directory, 'parameters.json');
  writeFileSync(file, JSON.stringify(parameters), { mode: 0o600 });
  try {
    awsText(
      'cloudformation',
      'deploy',
      '--stack-name',
      stackName,
      '--template-file',
      'infra/bot-stack.yml',
      '--capabilities',
      'CAPABILITY_IAM',
      '--no-fail-on-empty-changeset',
      '--parameter-overrides',
      `file://${file}`
    );
  } catch (error) {
    printFailures();
    throw error;
  }
};

const uploadCode = async (directory: string) => {
  const file = join(directory, 'bot.zip');
  writeFileSync(file, await packageBot());
  for (const name of [botFunction, `${stackName}-recovery-clock`]) {
    aws('lambda', 'update-function-code', '--function-name', name, '--zip-file', `fileb://${file}`);
    awsText('lambda', 'wait', 'function-updated-v2', '--function-name', name);
  }
};

const prepareStorage = (directory: string) => {
  const result = aws<{ FunctionError?: string }>(
    'lambda',
    'invoke',
    '--function-name',
    botFunction,
    '--cli-binary-format',
    'raw-in-base64-out',
    '--payload',
    '{"task":"prepare-storage"}',
    join(directory, 'result.json')
  );
  assert(
    !result.FunctionError,
    `Storage preparation failed; read the log group /aws/lambda/${botFunction}`
  );
};

const connectTelegram = async (bot: Bot, config: StagingConfig, url: string) => {
  await bot.api.setWebhook(url, {
    secret_token: config.webhookSecret,
    // Senza esecuzione riservata è questo a garantire un solo aggiornamento alla volta.
    max_connections: 1,
    allowed_updates: ['message', 'channel_post', 'callback_query'],
  });
  await registerTelegramCommands(bot);
  await registerAdminCommands(bot, config.logChannel);
};

const verifyUrl = async (url: string, secret: string) => {
  const post = (headers: Record<string, string>) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ update_id: 0 }),
      signal: AbortSignal.timeout(30_000),
    });
  assert((await post({})).status === 401, 'The bot accepts updates without the webhook secret');
  assert((await post({ [webhookSecretHeader]: secret })).ok, 'The bot does not answer');
};

const main = async () => {
  const config = stagingConfig(parse(readFileSync('.env.staging', 'utf8')));
  const { Account: account } = aws<{ Account: string }>('sts', 'get-caller-identity');
  assert(
    account === config.accountId,
    'The AWS CLI is signed in to a different account than AWS_ACCOUNT_ID'
  );
  const bot = new Bot(config.token);
  const me = await bot.api.getMe();
  await assertFreeBot(bot.api, stackUrl(currentStack()));
  const quota = aws<{ AccountLimit: { ConcurrentExecutions: number } }>(
    'lambda',
    'get-account-settings'
  ).AccountLimit.ConcurrentExecutions;

  const directory = mkdtempSync(join(tmpdir(), 'plex-staging-'));
  try {
    deployStack(stackParameters(config, me, quota), directory);
    await uploadCode(directory);
    prepareStorage(directory);
  } finally {
    rmSync(directory, { recursive: true });
  }
  const url = stackUrl(currentStack());
  assert(url, 'The stack has no public URL');
  await verifyUrl(url, config.webhookSecret);
  await connectTelegram(bot, config, url);
  console.log(
    JSON.stringify({
      staging: `@${me.username}`,
      sheetsCopy: Boolean(config.spreadsheet),
      plexChecks: Boolean(config.plexToken),
      reservedConcurrency: quota > 10,
    })
  );
};

main().catch((error: unknown) => {
  // Gli errori grezzi di Telegram e AWS possono contenere token o configurazione.
  const known = error instanceof CheckFailure;
  const telegram = error instanceof GrammyError && `Telegram ${error.method}: ${error.description}`;
  const missing = (error as NodeJS.ErrnoException)?.code === 'ENOENT';
  console.error(
    known
      ? error.message
      : telegram || (missing ? 'Missing .env.staging' : 'Staging deployment failed')
  );
  process.exitCode = 1;
});
