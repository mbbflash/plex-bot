import type { DurableObjectState } from 'cloudflare:workers';
import type { SeriesRound } from '../src/bot/tv-recovery';
import { sqlite } from './support/sqlite';

jest.mock(
  'cloudflare:workers',
  () => ({
    DurableObject: class {
      constructor(readonly ctx: unknown) {}
    },
  }),
  { virtual: true }
);
const bot = {
  recoverLogs: jest.fn(async (_options: object) => {}),
  recoverSeries: jest.fn(async (_round: SeriesRound) => false),
  fastRecovery: jest.fn(async () => {}),
  api: { getWebhookInfo: jest.fn(async () => ({ url: 'x' })), sendMessage: jest.fn() },
};
jest.mock('../src/configured-bot', () => ({
  configuredBot: () => bot,
  prepareTables: async () => {},
}));
jest.mock('../src/config/environment', () => ({
  __esModule: true,
  default: { production: () => ({ logChannel: '-1' }) },
}));
import { PlexBotObject } from '../src/cloudflare/bot-object';

let logged: jest.SpyInstance;
beforeEach(() => {
  logged = jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const object = () => {
  const storage = { sql: sqlite(), setAlarm: jest.fn(), deleteAlarm: jest.fn() };
  const ctx = { storage, blockConcurrencyWhile: async (work: () => Promise<void>) => work() };
  return new PlexBotObject(ctx as unknown as DurableObjectState, {});
};
const operations = () => logged.mock.calls.map(([line]) => JSON.parse(line).operation);
/** Come Cloudflare: una sveglia per volta, finché ce ne sono. */
const alarms = async (instance: PlexBotObject, count: number) => {
  for (let index = 0; index < count; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2));
    await instance.alarm();
  }
};

it('gives every job of the round its own execution', async () => {
  const instance = object();
  bot.recoverSeries.mockResolvedValueOnce(true);
  await instance.recover();
  expect(bot.recoverLogs).toHaveBeenCalledWith({ series: false });
  expect(bot.recoverSeries).not.toHaveBeenCalled();
  await alarms(instance, 5);
  expect(operations().slice(1).toSorted()).toEqual([
    'guard',
    'series',
    'series',
    'sheets-check',
    'sveglia',
  ]);
  const [[first], [second]] = bot.recoverSeries.mock.calls;
  expect(second).toBe(first);
  await instance.recover();
  await alarms(instance, 1);
  expect(bot.recoverSeries.mock.calls[2][0]).not.toBe(first);
});

it('goes on with the other jobs when one fails', async () => {
  const instance = object();
  bot.recoverLogs.mockRejectedValueOnce(new Error('offline'));
  await expect(instance.recover()).rejects.toThrow();
  bot.recoverSeries.mockRejectedValueOnce(new Error('offline'));
  await expect(alarms(instance, 1)).rejects.toThrow();
  await alarms(instance, 2);
  expect(operations().slice(1)).toEqual(['series', 'sheets-check', 'guard']);
});

it('says that backups are not configured', async () => {
  expect(await object().maintain({ action: 'backup' })).toEqual({
    report: { ok: false, problem: 'backup-off' },
    restart: false,
  });
});
