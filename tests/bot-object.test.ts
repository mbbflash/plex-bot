import type { DurableObjectState } from 'cloudflare:workers';
import type { SeriesRound } from '../src/bot/tv-recovery';
import { BotDatabase } from '../src/infrastructure/bot-database';
import { localDatabase } from '../src/infrastructure/local-database';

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
  refreshPlex: jest.fn(async () => {}),
  deliverNotices: jest.fn(async () => {}),
  nextNotice: jest.fn(async (): Promise<number | undefined> => undefined),
  announceArrivals: jest.fn(async () => {}),
  plexReachable: undefined as (() => Promise<boolean>) | undefined,
  recoverSeries: jest.fn(async (_round: SeriesRound) => false),
  fastRecovery: jest.fn(async () => {}),
  handleUpdate: jest.fn(async (_update: object) => {}),
  statistics: undefined as
    { due: () => boolean; run: () => Promise<boolean>; sample: () => Promise<void> } | undefined,
  radar: undefined as { due: () => boolean; run: () => Promise<number | undefined> } | undefined,
  recap: undefined as { due: () => boolean; run: () => Promise<void> } | undefined,
  api: { getWebhookInfo: jest.fn(async () => ({ url: 'x' })), sendMessage: jest.fn() },
};
jest.mock('../src/configured-bot', () => ({
  configuredBot: () => bot,
  prepareTables: async () => {},
  titleCatalog: () => ({
    search: async () => [{ ref: { type: 'movie', imdb: 'tt1' }, title: 'Dune' }],
  }),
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
  const storage = { sql: localDatabase(), setAlarm: jest.fn(), deleteAlarm: jest.fn() };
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
  await alarms(instance, 7);
  expect(bot.refreshPlex).toHaveBeenCalledTimes(1);
  expect(bot.announceArrivals).toHaveBeenCalledTimes(1);
  expect(operations().slice(1).toSorted()).toEqual([
    'arrivals',
    'guard',
    'plex',
    'series',
    'series',
    'sheets-check',
    'sveglia',
  ]);
  const [[first], [second]] = bot.recoverSeries.mock.calls;
  expect(second).toBe(first);
  await instance.recover();
  await alarms(instance, 2);
  expect(bot.recoverSeries.mock.calls[2][0]).not.toBe(first);
});

it('looks for the missing titles once, in their own execution and without writing to anyone', async () => {
  const instance = object();
  const database = new BotDatabase(instance['ctx'].storage.sql);
  await database.table('requests').addRow({ request_id: 'a', id: 'imdb.com/title/tt1' });
  bot.api.sendMessage.mockClear();
  await instance.recover();
  await alarms(instance, 7);
  await instance.recover();
  await alarms(instance, 7);
  expect(operations().filter((name) => name === 'titles')).toHaveLength(1);
  expect(await new BotDatabase(instance['ctx'].storage.sql).read('requests')).toEqual([
    expect.objectContaining({
      data: {
        request_id: 'a',
        id: 'imdb.com/title/tt1',
        title: 'Dune',
        content_type: 'movie',
        metadata_updated_at: expect.any(String),
      },
    }),
  ]);
  expect(bot.api.sendMessage).not.toHaveBeenCalled();
});

it('gives the notices left their own execution, and stops when nobody is waiting', async () => {
  const instance = object();
  bot.nextNotice.mockResolvedValueOnce(1).mockResolvedValueOnce(1);
  await instance.update('{"update_id":1}');
  await alarms(instance, 3);
  expect(bot.deliverNotices).toHaveBeenCalledTimes(2);
});

it('goes on with the other jobs when one fails', async () => {
  const instance = object();
  bot.recoverLogs.mockRejectedValueOnce(new Error('offline'));
  await expect(instance.recover()).rejects.toThrow();
  bot.recoverSeries.mockRejectedValueOnce(new Error('offline'));
  await expect(alarms(instance, 2)).rejects.toThrow();
  await alarms(instance, 2);
  expect(operations().slice(1)).toEqual(['plex', 'series', 'sheets-check', 'guard']);
});

it('gives the recap its own execution, only when it is due', async () => {
  const instance = object();
  const recap = { due: jest.fn(() => false), run: jest.fn(async () => {}) };
  bot.recap = recap;
  try {
    await instance.recover();
    await alarms(instance, 5);
    expect(recap.run).not.toHaveBeenCalled();
    recap.due.mockReturnValue(true);
    await instance.recover();
    await alarms(instance, 5);
    expect(recap.run).toHaveBeenCalledTimes(1);
    expect(operations()).toContain('recap');
  } finally {
    bot.recap = undefined;
  }
});

it('says that backups are not configured', async () => {
  expect(await object().maintain({ action: 'backup' })).toEqual({
    report: { ok: false, problem: 'backup-off' },
    restart: false,
  });
});

it('hands the update to the bot and gives the platform log an error without personal data', async () => {
  const instance = object();
  await instance.update('{"update_id":1}');
  expect(bot.handleUpdate).toHaveBeenCalledWith({ update_id: 1 });
  const error = Object.assign(new Error('testo privato'), { ctx: { token: 'production-token' } });
  bot.handleUpdate.mockRejectedValueOnce(error);
  const failure = await instance.update('{"update_id":2}').catch((reason: unknown) => reason);
  expect(failure).toBeInstanceOf(Error);
  expect(Object.keys(failure as Error)).toEqual([]);
  expect((failure as Error).stack).not.toMatch(/privato|production-token/);
});

it('runs no background job while waiting and starts again afterwards', async () => {
  const instance = object();
  await instance.recover();
  bot.recoverSeries.mockClear();
  process.env.BOT_STANDBY = 'true';
  try {
    await alarms(instance, 3);
    expect(bot.recoverSeries).not.toHaveBeenCalled();
  } finally {
    delete process.env.BOT_STANDBY;
  }
  await instance.recover();
  await alarms(instance, 2);
  expect(bot.recoverSeries).toHaveBeenCalledTimes(1);
});

it('checks Plex every five minutes and reads the library when it is back', async () => {
  const start = Date.now();
  let now = start;
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
  const answers = [true, false, true];
  bot.plexReachable = async () => answers.shift() ?? true;
  try {
    const instance = object();
    await instance.recover();
    now += 10;
    await alarms(instance, 6);
    expect(operations().slice(-2)).toEqual(['guard', 'arrivals']);
    bot.refreshPlex.mockClear();
    for (let check = 0; check < 2; check += 1) {
      now += 299_000;
      await instance.alarm();
      expect(operations().at(-1)).toBe('sveglia');
      now += 1_000;
      await instance.alarm();
      expect(operations().at(-1)).toBe('plex-check');
      expect(bot.refreshPlex).not.toHaveBeenCalled();
    }
    await instance.alarm();
    expect(bot.refreshPlex).toHaveBeenCalledTimes(1);
  } finally {
    bot.plexReachable = undefined;
    clock.mockRestore();
  }
});

it.each([
  ['at the next check', false],
  ['in the round of the 30 minutes', true],
])('checks Plex again %s before saying that it is offline', async (_when, round) => {
  let now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  process.env.CLOUDFLARE_ANALYTICS_TOKEN = 'token';
  let up = false;
  bot.plexReachable = async () => up;
  bot.api.sendMessage.mockClear();
  const next = async (instance: PlexBotObject) => {
    // Il giro arriva poco prima del controllo successivo, con quello precedente già vecchio.
    now += round ? 290_000 : 300_000;
    if (round) {
      await instance.recover();
      now += 10;
    }
    await alarms(instance, 7);
  };
  try {
    const instance = object();
    await instance.recover();
    now += 10;
    await alarms(instance, 7);
    up = true;
    await next(instance);
    expect(bot.api.sendMessage).not.toHaveBeenCalled();
    up = false;
    await next(instance);
    await next(instance);
    up = true;
    await next(instance);
    expect(bot.api.sendMessage.mock.calls.map(([, text]) => text)).toEqual([
      expect.stringContaining('Plex è offline'),
      expect.stringContaining('Plex è tornato online'),
    ]);
  } finally {
    delete process.env.CLOUDFLARE_ANALYTICS_TOKEN;
    bot.plexReachable = undefined;
    clock.mockRestore();
  }
});

it('prepares the statistics in their own executions, and samples Plex with its check', async () => {
  const instance = object();
  const run = jest.fn(async () => false).mockResolvedValueOnce(true);
  const sample = jest.fn(async () => {});
  bot.statistics = { due: () => true, run, sample };
  bot.plexReachable = async () => true;
  try {
    await instance.recover();
    await alarms(instance, 9);
    expect(operations().filter((name) => name === 'statistics')).toHaveLength(2);
    expect(run).toHaveBeenCalledTimes(2);
    expect(sample).toHaveBeenCalledTimes(1);
  } finally {
    bot.statistics = undefined;
    bot.plexReachable = undefined;
  }
});

it('goes on with the radar one execution at a time, after the wait it asks for', async () => {
  const instance = object();
  const run = jest
    .fn(async (): Promise<number | undefined> => undefined)
    .mockResolvedValueOnce(0)
    .mockResolvedValueOnce(60_000);
  bot.radar = { due: () => true, run };
  try {
    await instance.recover();
    await alarms(instance, 9);
    expect(run).toHaveBeenCalledTimes(2);
    expect(operations().filter((name) => name === 'radar')).toHaveLength(2);
  } finally {
    bot.radar = undefined;
  }
});

it('gives up on an update that always fails, after leaving time for a short outage', async () => {
  const now = jest.spyOn(Date, 'now');
  const instance = object();
  const receive = async (update_id: number, at: number) => {
    now.mockReturnValue(at);
    return instance.update(JSON.stringify({ update_id }));
  };
  const broken = new Error('Bad data');
  bot.handleUpdate.mockRejectedValue(broken);
  for (const at of [0, 1_000, 2_000, 3_000]) {
    await expect(receive(1, at)).rejects.toThrow();
  }
  await expect(receive(1, 60_000)).resolves.toBeUndefined();
  // Ogni messaggio ha il suo conto.
  await expect(receive(2, 60_000)).rejects.toThrow();
  bot.handleUpdate.mockReset().mockResolvedValue(undefined);
  await expect(receive(2, 61_000)).resolves.toBeUndefined();
});
