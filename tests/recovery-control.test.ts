import { RecoveryControl } from '../src/bot/recovery-control';
import { initialRecoveryState, parseRecoveryState } from '../src/domain/recovery-control';

const setup = () => {
  let state = initialRecoveryState();
  let time = Date.parse('2026-10-04T20:00:00Z');
  const actions: string[] = [];
  const store = {
    read: jest.fn(async () => ({ ...state })),
    write: jest.fn(async (next: typeof state) => {
      actions.push(next.mode);
      state = { ...next };
    }),
  };
  const scheduler = {
    setEnabled: jest.fn(async (enabled: boolean) => {
      actions.push(enabled ? 'enable' : 'disable');
    }),
    kick: jest.fn(async () => {
      actions.push('kick');
    }),
  };
  const recover = jest.fn(async () => {
    actions.push('recover');
  });
  const control = () => new RecoveryControl({ store, scheduler }, recover, () => time);
  return {
    store,
    scheduler,
    recover,
    control,
    actions,
    state: () => state,
    advance: (milliseconds: number) => {
      time += milliseconds;
    },
    tick: () => ({
      task: 'fast-recover-request-logs' as const,
      time: new Date(time).toISOString(),
      tick: Math.floor(time / 30_000),
    }),
  };
};

it('persists fast mode before scheduling and does not restart an active cycle', async () => {
  const test = setup();
  await test.control().start();
  expect(test.actions).toEqual(['fast', 'enable', 'kick']);
  await test.control().fastTick(test.tick());
  const startedAt = test.state().startedAt;
  await test.control().start();
  expect(test.state().startedAt).toBe(startedAt);
  expect(test.scheduler.kick).toHaveBeenCalledTimes(1);
});

it('claims ticks durably across cold starts and rejects duplicate sub-thirty-second work', async () => {
  const test = setup();
  await test.control().start();
  const tick = test.tick();
  await test.control().fastTick(tick);
  await test.control().fastTick(tick);
  test.advance(29_999);
  await test.control().fastTick(tick);
  expect(test.recover).toHaveBeenCalledTimes(1);
  test.advance(1);
  await test.control().fastTick(tick);
  expect(test.recover).toHaveBeenCalledTimes(1);
  await test.control().fastTick(test.tick());
  expect(test.recover).toHaveBeenCalledTimes(2);
});

it('persists stop before disabling and makes in-flight ticks inert even on alarm failure', async () => {
  const test = setup();
  await test.control().start();
  const tick = test.tick();
  test.scheduler.setEnabled.mockRejectedValueOnce(new Error('Alarm failure'));
  await expect(test.control().stop()).rejects.toThrow();
  expect(test.state().mode).toBe('normal');
  await test.control().fastTick(tick);
  expect(test.recover).not.toHaveBeenCalled();
  await test.control().stop();
  expect(test.scheduler.setEnabled).toHaveBeenLastCalledWith(false);
});

it('ignores ticks from a previous start and expired or future clock deliveries', async () => {
  const test = setup();
  await test.control().start();
  const old = test.tick();
  await test.control().stop();
  test.advance(10_000);
  await test.control().start();
  await test.control().fastTick(old);
  const stale = test.tick();
  test.advance(120_001);
  await test.control().fastTick(stale);
  await test.control().fastTick({ ...old, time: 'invalid' });
  await test.control().fastTick({ ...old, time: '2099-01-01T00:00:00Z' });
  expect(test.recover).not.toHaveBeenCalled();
});

it('normal schedule reconciles the clock and processes only normal-mode work', async () => {
  const test = setup();
  await test.control().normalTick();
  expect(test.scheduler.setEnabled).toHaveBeenLastCalledWith(false);
  expect(test.recover).toHaveBeenCalledTimes(1);
  await test.control().start();
  await test.control().normalTick();
  expect(test.scheduler.setEnabled).toHaveBeenLastCalledWith(true);
  expect(test.recover).toHaveBeenCalledTimes(1);
  expect(await test.control().status()).toContain('30 secondi');
  await test.control().stop();
  expect(await test.control().status()).toContain('30 minuti');
});

it('retains a claim when recovery fails so retry cannot immediately double-process', async () => {
  const test = setup();
  await test.control().start();
  test.recover.mockRejectedValueOnce(new Error('storage outage'));
  await expect(test.control().fastTick(test.tick())).rejects.toThrow();
  await test.control().fastTick(test.tick());
  expect(test.recover).toHaveBeenCalledTimes(1);
});

it.each([
  { mode: 'other', started_at: '0', last_tick_at: '0' },
  { mode: 'fast', started_at: '', last_tick_at: '0' },
  { mode: 'normal', started_at: '0', last_tick_at: '-1' },
  { mode: 'normal', started_at: 'NaN', last_tick_at: '0' },
])('rejects malformed persisted control %j', (state) => {
  expect(() => parseRecoveryState(state)).toThrow();
});
