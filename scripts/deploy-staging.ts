import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'dotenv';
import { Bot } from 'grammy';
import { assert, aws, awsText, CheckFailure, useRegion } from './aws-cli';
import type { Stacks } from './production-contracts';
import { stackName, stackParameters, stagingConfig } from './staging-config';
import { exercise } from './staging-exercise';
import { packageBot } from './staging-package';
import {
  assertFreeBot,
  assertLogChannel,
  connectTelegram,
  reportFailure,
  verifyUrl,
} from './staging-telegram';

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

/** Una configurazione cambiata fa partire esecuzioni nuove: la prossima è sempre a freddo. */
const unload = async (): Promise<void> => {
  awsText(
    'lambda',
    'update-function-configuration',
    '--function-name',
    botFunction,
    '--description',
    `Cold start ${Date.now()}`
  );
  awsText('lambda', 'wait', 'function-updated-v2', '--function-name', botFunction);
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

const main = async () => {
  const config = stagingConfig(parse(readFileSync('.env.staging', 'utf8')));
  useRegion(config.region);
  const { Account: account } = aws<{ Account: string }>('sts', 'get-caller-identity');
  assert(
    account === config.accountId,
    'The AWS CLI is signed in to a different account than AWS_ACCOUNT_ID'
  );
  const bot = new Bot(config.token);
  const me = await bot.api.getMe();
  const ownUrl = stackUrl(currentStack());
  await assertFreeBot(bot.api, (url) => url === ownUrl);
  await assertLogChannel(bot.api, config.logChannel, me.id);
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
  if (process.argv.includes('--exercise')) {
    await exercise(bot, config, url, unload);
  }
};

main().catch(reportFailure);
