import { checkedTables, differences, restoreTarget } from '../scripts/database-source';
import { maintenance, type SavedTables } from '../src/cloudflare/maintenance';
import { prepareTables } from '../src/configured-bot';
import { tableNames } from '../src/infrastructure/stored-tables';
import { localDatabase } from '../src/infrastructure/local-database';

jest.mock('../src/cloudflare/bot-object', () => ({ PlexBotObject: jest.fn() }));
import worker from '../src/cloudflare/worker';

const secret = 'm'.repeat(40);
const point = `00000001-00000002-00000003-${'a'.repeat(32)}`;
const request = {
  request_id: '11111111-1111-4111-a111-111111111111',
  id: 'https://www.imdb.com/title/tt1375666',
  season: '',
  madeby: '7',
  users: '7',
  timestamp: '1700000000000',
  status: 'open',
  title: 'Inception',
};
const empty = () =>
  Object.fromEntries(tableNames.map((name) => [name, []])) as unknown as SavedTables;

beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}));

const database = () => {
  const sql = localDatabase();
  const storage = {
    sql,
    setAlarm: jest.fn(),
    deleteAlarm: jest.fn(),
    transactionSync: <Value>(work: () => Value): Value => {
      sql.exec('BEGIN');
      try {
        const value = work();
        sql.exec('COMMIT');
        return value;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
    getCurrentBookmark: jest.fn(async () => 'before'),
    getBookmarkForTime: jest.fn(async (time: number) => `at-${time}`),
    onNextSessionRestoreBookmark: jest.fn(async () => 'undo'),
  };
  const ctx = { id: { jurisdiction: 'eu' }, storage };
  return {
    storage,
    run: (action: Parameters<typeof maintenance>[1], prepare = prepareTables) =>
      maintenance(ctx, action, prepare),
  };
};

const backup = () => checkedTables({ ...empty(), requests: [{ ...request }] });

it('imports a backup without users and approves who made its requests', async () => {
  const { run } = database();
  const tables = backup();
  expect(await run({ action: 'import', tables })).toEqual({
    report: { ok: true, undo: 'before' },
    restart: true,
  });
  const { report, restart } = await run({ action: 'export' });
  expect(restart).toBe(false);
  expect(report).toMatchObject({ ok: true, jurisdiction: 'eu' });
  expect(report.rows).toMatchObject({ requests: 1, bot_users: 1, bot_panels: 1, bot_control: 1 });
  expect(report.tables!.bot_users[0]).toMatchObject({ user_id: '7', status: 'approved' });
  expect(differences(tables, report.tables!)).toEqual([]);
  report.tables!.requests[0].status = 'closed';
  expect(differences(tables, report.tables!)).toEqual(['requests']);
});

it('replaces existing requests only when asked', async () => {
  const { run } = database();
  const tables = backup();
  await run({ action: 'import', tables });
  expect((await run({ action: 'import', tables })).report).toMatchObject({ problem: 'not-empty' });
  expect((await run({ action: 'import', tables, replace: true })).report.ok).toBe(true);
  expect((await run({ action: 'status' })).report.rows).toMatchObject({ requests: 1 });
});

it('keeps the previous data when an import fails', async () => {
  const { run, storage } = database();
  const tables = backup();
  await run({ action: 'import', tables });
  const broken = { ...tables, requests: [...tables.requests, { title: 'Senza ID' }] };
  await expect(run({ action: 'import', tables: broken, replace: true })).rejects.toThrow();
  expect((await run({ action: 'status' })).report.rows).toMatchObject({
    requests: 1,
    bot_users: 1,
  });
  const refused = await run({ action: 'import', tables, replace: true }, async () => {
    throw new Error('ambiguous');
  });
  expect(refused).toEqual({ report: { ok: false, problem: 'invalid-data' }, restart: true });
  expect(storage.onNextSessionRestoreBookmark).toHaveBeenCalledWith('before');
});

it('imports a backup made before 3.1.2, keeping cells the bot no longer uses', async () => {
  const { run } = database();
  const tables = backup();
  tables.requests[0].season_intents = '[]';
  const old = checkedTables({ ...tables, season_contexts: [{ token: 'a' }] } as SavedTables);
  expect((await run({ action: 'import', tables: old })).report.ok).toBe(true);
  const { report } = await run({ action: 'export' });
  expect(report.tables!.requests).toEqual(tables.requests);
  expect(report.tables).not.toHaveProperty('season_contexts');
});

it('restores a moment or a previous point', async () => {
  const { run, storage } = database();
  expect(await run({ action: 'restore', to: 5 })).toEqual({
    report: { ok: true, undo: 'undo' },
    restart: true,
  });
  expect(storage.onNextSessionRestoreBookmark).toHaveBeenLastCalledWith('at-5');
  await run({ action: 'restore', to: point });
  expect(storage.onNextSessionRestoreBookmark).toHaveBeenLastCalledWith(point);
});

it('accepts only a recent moment or a printed point', () => {
  const now = new Date('2026-12-31T12:00').getTime();
  expect(restoreTarget(point, now)).toBe(point);
  expect(restoreTarget('2026-12-30T08:30', now)).toBe(new Date('2026-12-30T08:30').getTime());
  for (const value of [undefined, 'ieri', '2026-12-31', '2026-12-31T12:01', '2026-11-30T12:00']) {
    expect(() => restoreTarget(value, now)).toThrow();
  }
});

it('refuses a backup with repeated or missing keys', () => {
  const panels = [{ key: 'recovery' }, { key: 'recovery' }];
  expect(() => checkedTables({ ...backup(), bot_panels: panels })).toThrow('same identity');
  expect(() => checkedTables({ ...empty(), requests: [{ title: 'x' }] })).toThrow('no identity');
});

it('opens maintenance only with its own temporary secret', async () => {
  const bot = {
    update: jest.fn(),
    recover: jest.fn(),
    maintain: jest.fn(async () => ({ report: { ok: true, undo: 'u' }, restart: true })),
    restart: jest.fn(async () => Promise.reject(new Error('aborted'))),
    resume: jest.fn(async () => ({
      report: { ok: true, jurisdiction: 'eu', rows: { requests: 3 } },
      restart: false,
    })),
  };
  const telegram = 't'.repeat(40);
  const env = {
    BOT: { jurisdiction: () => ({ idFromName: (id: string) => id, get: () => bot }) },
    TELEGRAM_WEBHOOK_SECRET: telegram,
  };
  const call = (header: string, extra = {}) =>
    worker.fetch(
      new Request('https://bot.test/maintenance', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': header },
        body: JSON.stringify({ action: 'import', tables: empty() }),
      }),
      { ...env, ...extra }
    );
  expect((await call(secret)).status).toBe(401);
  expect((await call(telegram)).status).toBe(401);
  expect((await call(telegram, { MAINTENANCE_SECRET: secret })).status).toBe(401);
  expect(bot.maintain).not.toHaveBeenCalled();
  const response = await call(secret, { MAINTENANCE_SECRET: secret });
  expect(await response.json()).toEqual({
    ok: true,
    undo: 'u',
    jurisdiction: 'eu',
    rows: { requests: 3 },
  });
  expect(bot.update).not.toHaveBeenCalled();
});
