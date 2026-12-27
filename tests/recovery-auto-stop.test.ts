import { RecoveryControl } from '../src/bot/recovery-control';
import { initialRecoveryState } from '../src/domain/recovery-control';

const setup = (pending?: () => Promise<boolean>) => {
  let state = initialRecoveryState();
  const actions: string[] = [];
  const store = {
    read: jest.fn(async () => ({ ...state })),
    write: jest.fn(async (next: typeof state) => {
      state = next;
      actions.push(next.mode);
    }),
  };
  const scheduler = {
    setEnabled: jest.fn(async (enabled: boolean) => {
      actions.push(enabled ? 'enable' : 'disable');
    }),
    kick: jest.fn(),
  };
  const time = Date.parse('2026-10-04T20:00:00Z');
  const recover = jest.fn(async () => {
    actions.push('recover');
  });
  const control = new RecoveryControl({ store, scheduler }, recover, () => time, pending);
  const tick = {
    task: 'fast-recover-request-logs' as const,
    time: new Date(time).toISOString(),
    tick: Math.floor(time / 30_000),
  };
  return { control, scheduler, recover, tick, actions, state: () => state };
};

it('stops after the final recovery and ignores remaining clock deliveries', async () => {
  const pending = jest.fn(async () => false);
  const test = setup(pending);
  await test.control.start();
  await test.control.fastTick(test.tick);
  expect(test.actions.slice(-3)).toEqual(['recover', 'normal', 'disable']);
  expect(test.state().mode).toBe('normal');
  await test.control.fastTick(test.tick);
  expect(test.recover).toHaveBeenCalledTimes(1);
  expect(pending).toHaveBeenCalledTimes(1);
  await test.control.normalTick();
  expect(test.recover).toHaveBeenCalledTimes(2);
});

it('retains fast mode while a retry is waiting or inspection is unavailable', async () => {
  for (const pending of [async () => true, undefined]) {
    const test = setup(pending);
    await test.control.start();
    await test.control.fastTick(test.tick);
    expect(test.state().mode).toBe('fast');
    expect(test.scheduler.setEnabled).not.toHaveBeenCalledWith(false);
  }
});

it('keeps fast mode on inspection failure without repeating the claimed tick', async () => {
  const pending = jest.fn(async () => {
    throw new Error('Sheet unavailable');
  });
  const test = setup(pending);
  await test.control.start();
  await expect(test.control.fastTick(test.tick)).rejects.toThrow('Sheet unavailable');
  expect(test.state().mode).toBe('fast');
  await test.control.fastTick(test.tick);
  expect(pending).toHaveBeenCalledTimes(1);
});

it('persists automatic stop before a failed alarm disable and reconciles later', async () => {
  const test = setup(async () => false);
  await test.control.start();
  test.scheduler.setEnabled.mockRejectedValueOnce(new Error('Alarm unavailable'));
  await expect(test.control.fastTick(test.tick)).rejects.toThrow('Alarm unavailable');
  expect(test.state().mode).toBe('normal');
  await test.control.fastTick(test.tick);
  expect(test.recover).toHaveBeenCalledTimes(1);
  await test.control.normalTick();
  expect(test.scheduler.setEnabled).toHaveBeenLastCalledWith(false);
});

it('does not declare completion when request recovery itself fails', async () => {
  const pending = jest.fn(async () => false);
  const test = setup(pending);
  await test.control.start();
  test.recover.mockRejectedValueOnce(new Error('delivery unavailable'));
  await expect(test.control.fastTick(test.tick)).rejects.toThrow();
  expect(pending).not.toHaveBeenCalled();
  expect(test.state().mode).toBe('fast');
});
