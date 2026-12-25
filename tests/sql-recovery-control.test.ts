import {
  prepareRecoveryControl,
  SqlRecoveryStateStore,
} from '../src/infrastructure/sql-recovery-control';
import { memoryDatabase } from './support/memory-database';

it('prepares missing storage idempotently with normal mode', async () => {
  const { database, rows } = memoryDatabase();
  await expect(new SqlRecoveryStateStore(database).read()).rejects.toThrow('Missing');
  await prepareRecoveryControl(database);
  await prepareRecoveryControl(database);
  expect(rows('bot_control')).toHaveLength(1);
  expect(await new SqlRecoveryStateStore(database).read()).toEqual({
    mode: 'normal',
    startedAt: 0,
    lastTickAt: 0,
  });
});

it('preserves active state across preparation and adapter recreation', async () => {
  const { database, rows } = memoryDatabase();
  await prepareRecoveryControl(database);
  const state = { mode: 'fast' as const, startedAt: 1000, lastTickAt: 2000 };
  await new SqlRecoveryStateStore(database).write(state);
  await prepareRecoveryControl(database);
  expect(await new SqlRecoveryStateStore(database).read()).toEqual(state);
  expect(rows('bot_control')).toHaveLength(1);
});

it('fails closed on malformed stored state', async () => {
  const { database, seed, rows } = memoryDatabase();
  const damaged = { key: 'recovery', mode: 'invalid', started_at: '0', last_tick_at: '0' };
  await seed('bot_control', damaged);
  await expect(prepareRecoveryControl(database)).rejects.toThrow('Invalid');
  expect(rows('bot_control')).toEqual([damaged]);
});
