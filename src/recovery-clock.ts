import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import type { FastRecoveryTick } from './domain/recovery-control';

interface ClockEvent {
  time: string;
}

export const runRecoveryClock = async (
  event: ClockEvent,
  invoke: (payload: FastRecoveryTick) => Promise<void>,
  wait: (milliseconds: number) => Promise<void>
): Promise<void> => {
  if (!Number.isFinite(Date.parse(event.time))) {
    throw new Error('Invalid recovery clock time');
  }
  const payload = {
    task: 'fast-recover-request-logs' as const,
    time: event.time,
    tick: Math.floor(Date.parse(event.time) / 30_000),
  };
  await invoke(payload);
  await wait(30_000);
  await invoke({ ...payload, tick: payload.tick + 1 });
};

const lambda = new LambdaClient({});
export const handler = (event: ClockEvent): Promise<void> =>
  runRecoveryClock(
    event,
    async (payload) => {
      const name = process.env.RECOVERY_BOT_FUNCTION;
      if (!name) {
        throw new Error('Missing recovery bot target');
      }
      await lambda.send(
        new InvokeCommand({
          FunctionName: name,
          InvocationType: 'Event',
          Payload: Buffer.from(JSON.stringify(payload)),
        })
      );
    },
    (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))
  );
