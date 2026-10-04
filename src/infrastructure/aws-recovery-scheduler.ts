import { EventBridgeClient, PutRuleCommand } from '@aws-sdk/client-eventbridge';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import type { RecoveryScheduler } from '../domain/recovery-control';

export class AwsRecoveryScheduler implements RecoveryScheduler {
  constructor(
    private readonly rule: string,
    private readonly clock: string,
    private readonly events = new EventBridgeClient({}),
    private readonly lambda = new LambdaClient({})
  ) {}

  async setEnabled(enabled: boolean): Promise<void> {
    await this.events.send(
      new PutRuleCommand({
        Name: this.rule,
        ScheduleExpression: 'rate(1 minute)',
        State: enabled ? 'ENABLED' : 'DISABLED',
        Description: 'Temporary admin-controlled fast request recovery clock',
      })
    );
  }

  async kick(time: string): Promise<void> {
    await this.lambda.send(
      new InvokeCommand({
        FunctionName: this.clock,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify({ time })),
      })
    );
  }
}
