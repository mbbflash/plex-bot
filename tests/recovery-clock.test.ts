import { runRecoveryClock } from '../src/recovery-clock';
import type { FastRecoveryTick } from '../src/domain/recovery-control';

it('waits outside the writer and schedules two short calls separated by thirty seconds', async () => {
  const actions: string[] = [];
  const invoke = jest.fn(async (_payload: FastRecoveryTick) => {
    actions.push('invoke');
  });
  const wait = jest.fn(async (milliseconds: number) => {
    actions.push(`wait:${milliseconds}`);
  });
  await runRecoveryClock({ time: '2026-10-04T20:00:00Z' }, invoke, wait);
  expect(actions).toEqual(['invoke', 'wait:30000', 'invoke']);
  expect(invoke.mock.calls).toHaveLength(2);
  expect(invoke.mock.calls[1][0].tick).toBe(invoke.mock.calls[0][0].tick + 1);
});

it('rejects malformed clock input before invoking the writer', async () => {
  const invoke = jest.fn();
  await expect(runRecoveryClock({ time: 'invalid' }, invoke, jest.fn())).rejects.toThrow();
  expect(invoke).not.toHaveBeenCalled();
});
