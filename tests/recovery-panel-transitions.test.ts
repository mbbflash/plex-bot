import { RecoveryControl } from '../src/bot/recovery-control';
import { initialRecoveryState, type RecoveryState } from '../src/domain/recovery-control';

const setup = () => {
  let state = initialRecoveryState();
  const store = {
    read: jest.fn(async () => ({ ...state })),
    write: jest.fn(async (next: RecoveryState) => {
      state = next;
    }),
  };
  const updatePanel = jest.fn(async (_mode: RecoveryState['mode']) => {});
  const scheduler = { setEnabled: jest.fn(), kick: jest.fn() };
  const now = Date.parse('2026-10-04T20:00:00Z');
  const recover = jest.fn(async () => {});
  const control = new RecoveryControl(
    { store, scheduler, updatePanel },
    recover,
    () => now,
    async () => false
  );
  const tick = {
    task: 'fast-recover-request-logs' as const,
    time: new Date(now).toISOString(),
    tick: Math.floor(now / 30_000),
  };
  return { control, scheduler, updatePanel, recover, tick, state: () => state };
};

it('refreshes fast mode on start and normal mode on automatic completion', async () => {
  const test = setup();
  await test.control.start();
  expect(test.updatePanel).toHaveBeenLastCalledWith('fast');
  await test.control.fastTick(test.tick);
  expect(test.state().mode).toBe('normal');
  expect(test.updatePanel).toHaveBeenLastCalledWith('normal');
});

it('updates the stored-mode display even if disabling the alarm fails after stop', async () => {
  const test = setup();
  await test.control.start();
  test.scheduler.setEnabled.mockRejectedValueOnce(new Error('Alarm unavailable'));
  await expect(test.control.stop()).rejects.toThrow();
  expect(test.state().mode).toBe('normal');
  expect(test.updatePanel).toHaveBeenLastCalledWith('normal');
});

it('does not roll back mode when card rendering fails and normal reconciliation retries it', async () => {
  const test = setup();
  test.updatePanel.mockRejectedValueOnce(new Error('Telegram unavailable'));
  await test.control.start();
  expect(test.state().mode).toBe('fast');
  await test.control.normalTick();
  expect(test.updatePanel).toHaveBeenCalledTimes(2);
  expect(test.recover).not.toHaveBeenCalled();
});

it('surfaces refresh failures while normal recovery still attempts a display repair', async () => {
  const test = setup();
  test.updatePanel.mockRejectedValueOnce(new Error('Telegram unavailable'));
  await expect(test.control.refresh()).rejects.toThrow();
  test.recover.mockRejectedValueOnce(new Error('Storage unavailable'));
  await expect(test.control.normalTick()).rejects.toThrow();
  expect(test.updatePanel).toHaveBeenLastCalledWith('normal');
});
