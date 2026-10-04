import type { EventBridgeClient } from '@aws-sdk/client-eventbridge';
import type { LambdaClient } from '@aws-sdk/client-lambda';
import { AwsRecoveryScheduler } from '../src/infrastructure/aws-recovery-scheduler';

it('updates only the configured rule with its one-minute driver schedule', async () => {
  const events = { send: jest.fn() };
  const lambda = { send: jest.fn() };
  const adapter = new AwsRecoveryScheduler(
    'plex-bot-prod-fast-recovery',
    'clock',
    events as unknown as EventBridgeClient,
    lambda as unknown as LambdaClient
  );
  await adapter.setEnabled(true);
  await adapter.setEnabled(false);
  expect(events.send.mock.calls.map(([command]) => command.input)).toEqual([
    expect.objectContaining({
      Name: 'plex-bot-prod-fast-recovery',
      State: 'ENABLED',
      ScheduleExpression: 'rate(1 minute)',
    }),
    expect.objectContaining({
      Name: 'plex-bot-prod-fast-recovery',
      State: 'DISABLED',
      ScheduleExpression: 'rate(1 minute)',
    }),
  ]);
  expect(lambda.send).not.toHaveBeenCalled();
});

it('requests an asynchronous clock run without putting credentials in its payload', async () => {
  const events = { send: jest.fn() };
  const lambda = { send: jest.fn() };
  const adapter = new AwsRecoveryScheduler(
    'rule',
    'clock',
    events as unknown as EventBridgeClient,
    lambda as unknown as LambdaClient
  );
  const time = '2026-10-04T20:00:00Z';
  await adapter.kick(time);
  const input = lambda.send.mock.calls[0][0].input;
  expect(input.FunctionName).toBe('clock');
  expect(input.InvocationType).toBe('Event');
  expect(JSON.parse(Buffer.from(input.Payload).toString())).toEqual({ time });
});
