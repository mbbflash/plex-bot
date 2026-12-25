import { readFileSync } from 'node:fs';

it('reserves Lambda time beyond the bounded Matflix status probe', () => {
  const configuration = readFileSync('serverless.yml', 'utf8');

  expect(configuration).toMatch(
    /functions:\s+bot:\s+handler: src\/index\.handler\s+timeout: 60\s+reservedConcurrency: 1\s+events:/
  );
  expect(configuration).toMatch(/rate: rate\(30 minutes\)\s+input:\s+task: recover-request-logs/);
  expect(configuration).toContain('Type: AWS::CloudWatch::Alarm');
  expect(configuration).toContain('MetricName: Failed');
  expect(configuration).toContain('MetricName: RecoveryError');
});

it('isolates the fast clock from bot credentials and keeps its schedule disabled by default', () => {
  const configuration = readFileSync('serverless.yml', 'utf8');
  const provider = configuration.split('provider:')[1].split('build:')[0];
  const clock = configuration.split('  recoveryClock:')[1].split('resources:')[0];
  expect(provider).not.toContain('TELEGRAM_BOT_TOKEN');
  expect(clock).not.toMatch(/TELEGRAM_|GOOGLE_|PLEX_TOKEN/);
  expect(clock).toContain('timeout: 75');
  expect(clock).not.toContain('reservedConcurrency');
  expect(clock).toMatch(/rate: rate\(1 minute\)\s+enabled: false/);
  expect(clock).toContain('RECOVERY_BOT_FUNCTION: plex-bot-prod-bot');
  expect(provider).toContain('Action: events:PutRule');
  expect(provider).toContain(':rule/plex-bot-prod-fast-recovery');
});

it('keeps the database inside the always-free quota and safe from stack removal', () => {
  const configuration = readFileSync('serverless.yml', 'utf8');
  const table = configuration.split('    BotTable:')[1].split('RequestDeliveryFailureAlarm:')[0];
  expect(table).toContain('DeletionPolicy: Retain');
  expect(table).toContain('DeletionProtectionEnabled: true');
  expect(table).toContain('BillingMode: PROVISIONED');
  expect(table).toMatch(/ReadCapacityUnits: 20\s+WriteCapacityUnits: 20/);
  expect(configuration).not.toMatch(/PAY_PER_REQUEST|ScalableTarget|dynamodb:\*/);
});

it.each(['serverless.yml', 'infra/bot-stack.yml'])(
  'lets the bot delete only expired choices in %s',
  (file) => {
    const [before, ...rest] = readFileSync(file, 'utf8').split('dynamodb:DeleteItem');
    expect(before).toContain('dynamodb:PutItem');
    expect(rest).toHaveLength(1);
    expect(rest[0].split('- Effect:')[0]).toMatch(
      /Condition:\s+ForAllValues:StringEquals:\s+dynamodb:LeadingKeys: \[season_contexts, series_request_batches\]/
    );
  }
);
