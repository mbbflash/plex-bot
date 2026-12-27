import { Guard } from '../src/cloudflare/guard';
import { nextNight } from '../src/domain/night';
import { openBackup } from '../src/cloudflare/backup-file';
import { BotDatabase } from '../src/infrastructure/bot-database';
import { tableSchemas, type TableName } from '../src/infrastructure/stored-tables';
import { backupKeys, googleScript, scriptAddress } from './support/watchdog';
import { localDatabase } from '../src/infrastructure/local-database';

const HOUR = 3_600_000;
const start = Date.UTC(2026, 0, 10, 12);
const keys = backupKeys();
const healthy = { url: 'https://bot.test', pending_update_count: 0 };

let now = start;
beforeEach(() => {
  now = start;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const setup = (watchdog = true) => {
  const sql = localDatabase();
  const database = new BotDatabase(sql);
  const script = googleScript();
  const tell = jest.fn(async (_text: string) => {});
  const webhook = jest.fn(
    async (): Promise<typeof healthy & { last_error_date?: number }> => healthy
  );
  const plexReachable = jest.fn(async () => true);
  const create = () =>
    new Guard({
      sql,
      database,
      tell,
      webhook,
      plexReachable,
      now: () => now,
      fetcher: script.asFetch,
      ...(watchdog && {
        watchdog: { url: scriptAddress, secret: 'a'.repeat(64), publicKey: keys.publicKey },
      }),
    });
  return { database, script, tell, webhook, plexReachable, create, guard: create() };
};
type Setup = ReturnType<typeof setup>;
const after = async ({ guard }: Pick<Setup, 'guard'>, hours: number) => {
  now += hours * HOUR;
  await guard.check();
};
const add = ({ database }: Setup, table: TableName, row: Record<string, string>) =>
  database.table(table).addRow(row);
const texts = ({ tell }: Setup) => tell.mock.calls.map(([text]) => text);
const failingTelegram = () => ({
  ...healthy,
  pending_update_count: 3,
  last_error_date: Math.floor(now / 1000) - 60,
});

it('stays silent when everything works', async () => {
  const h = setup();
  h.guard.sheetsCopied(true);
  await after(h, 0);
  await after(h, 30);
  expect(h.tell).not.toHaveBeenCalled();
  expect(h.script.messages[1]).toMatchObject({ kind: 'heartbeat', problems: [] });
});

it('reports a problem once, reminds daily, survives restarts and says when it is over', async () => {
  const h = setup();
  h.guard.sheetsCopied(false);
  await after(h, 1);
  expect(h.tell).not.toHaveBeenCalled();
  h.guard.sheetsCopied(false);
  await after(h, 1);
  expect(texts(h)).toEqual([expect.stringContaining('Google Sheets è fermo')]);
  const restarted = { guard: h.create() };
  await after(restarted, 1);
  await after(restarted, 22);
  expect(h.tell).toHaveBeenCalledTimes(1);
  await after(restarted, 1);
  expect(h.tell).toHaveBeenCalledTimes(2);
  restarted.guard.sheetsCopied(true);
  await after(restarted, 1);
  await after(restarted, 48);
  expect(texts(h).slice(2)).toEqual([expect.stringContaining('Problema risolto')]);
});

it('ignores a problem that ends before anyone needs to know', async () => {
  const h = setup();
  h.webhook.mockResolvedValueOnce(failingTelegram());
  await after(h, 0);
  await after(h, 0.5);
  h.webhook.mockResolvedValueOnce(failingTelegram());
  await after(h, 0.5);
  expect(h.tell).not.toHaveBeenCalled();
  h.webhook.mockImplementation(async () => failingTelegram());
  await after(h, 0.5);
  expect(texts(h)).toEqual([expect.stringContaining('Telegram non riesce')]);
});

it('does not guess about what it could not check', async () => {
  const h = setup();
  h.webhook.mockRejectedValue(new Error('offline'));
  h.plexReachable.mockRejectedValue(new Error('offline'));
  await h.guard.checkPlex();
  await after(h, 0);
  await after(h, 48);
  await h.guard.checkPlex();
  expect(h.tell).not.toHaveBeenCalled();
});

it('hands to the script the problems it cannot write in the channel', async () => {
  const h = setup();
  h.tell.mockRejectedValue(new Error('channel deleted'));
  h.guard.sheetsCopied(false);
  await after(h, 0);
  await after(h, 2);
  expect(h.script.messages[1].problems).toEqual([expect.stringContaining('Google Sheets è fermo')]);
  h.tell.mockResolvedValue();
  await after(h, 0.5);
  expect(h.script.messages[2].problems).toEqual([]);
  expect(h.tell).toHaveBeenCalledTimes(2);
});

/** Un controllo ogni 5 minuti; restituisce quante volte Plex è tornato. */
const plexChecks = async (h: Setup, count: number, up: boolean) => {
  h.plexReachable.mockResolvedValue(up);
  let returned = 0;
  for (let index = 0; index < count; index += 1) {
    now += HOUR / 12;
    returned += Number(await h.guard.checkPlex());
  }
  return returned;
};

it('says once that Plex is offline and once that it is back', async () => {
  const h = setup();
  await plexChecks(h, 1, true);
  await plexChecks(h, 1, false);
  expect(h.tell).not.toHaveBeenCalled();
  await plexChecks(h, 1, false);
  expect(texts(h)).toEqual([expect.stringMatching(/^🔴 Plex è offline\./)]);
  // Trenta ore, compresi i controlli generali: nessun promemoria.
  await plexChecks(h, 359, false);
  await h.guard.check();
  expect(h.tell).toHaveBeenCalledTimes(1);
  expect(await plexChecks(h, 3, true)).toBe(1);
  expect(texts(h).slice(1)).toEqual(['🟢 Plex è tornato online dopo circa 1 giorno e 6 ore']);
});

it('ignores a quick restart of Plex but notices that it is back', async () => {
  const h = setup();
  await plexChecks(h, 1, false);
  expect(await plexChecks(h, 2, true)).toBe(1);
  expect(h.tell).not.toHaveBeenCalled();
});

it('tells that Plex is back later when the channel does not answer', async () => {
  const h = setup();
  await plexChecks(h, 2, false);
  h.tell.mockRejectedValueOnce(new Error('offline'));
  expect(await plexChecks(h, 1, true)).toBe(1);
  expect(await plexChecks(h, 2, true)).toBe(0);
  expect(texts(h).slice(1)).toEqual([
    '🟢 Plex è tornato online dopo circa 10 minuti',
    '🟢 Plex è tornato online dopo circa 10 minuti',
  ]);
});

const event = (changes: object) =>
  JSON.stringify({ attempts: 5, retryAt: start, failed: true, ...changes });
it.each<[TableName, Record<string, string>, boolean]>([
  ['requests', { delivery_status: 'failed', status: '' }, true],
  ['requests', { delivery_status: 'failed', status: 'annullata' }, false],
  ['requests', { delivery_status: 'pending', status: '' }, false],
  ['content_issues', { payload: '{"deliveryFailed":true,"status":"open"}' }, true],
  ['content_issues', { payload: '{"deliveryFailed":true,"status":"resolved"}' }, false],
  ['notification_archive', { payload: event({}) }, true],
  // Chi ha bloccato il bot non è un guasto, e un vecchio errore non torna ogni giorno.
  ['notification_archive', { payload: event({ attempts: 1 }) }, false],
  ['notification_archive', { payload: event({ retryAt: start - 25 * HOUR }) }, false],
])('looks for undelivered messages in %s %j', async (table, row, alarming) => {
  const h = setup();
  await add(h, table, { [tableSchemas[table].key]: 'x', ...row });
  await add(h, 'content_issues', { id: 'illeggibile', payload: '{' });
  await h.guard.check();
  expect(texts(h)).toEqual(alarming ? [expect.stringContaining('/resend')] : []);
});

it('sends one backup each night that only the owner can open', async () => {
  const h = setup();
  await add(h, 'requests', {
    request_id: 'r1',
    id: 'tt1',
    title: 'Titolo privato',
  });
  expect(h.guard.backupDue()).toBe(true);
  expect(await h.guard.backup()).toBe(true);
  const { content } = h.script.messages[0] as { content: string };
  expect(content).not.toContain('Titolo');
  const { tables } = await openBackup(content, keys.privateKey);
  expect(tables.requests).toEqual([expect.objectContaining({ title: 'Titolo privato' })]);
  expect(h.create().backupDue()).toBe(false);
  now = Date.UTC(2026, 0, 11, 2);
  expect(h.guard.backupDue()).toBe(true);
});

it('retries a failed backup and reports it after two days', async () => {
  const h = setup();
  h.script.fetcher.mockRejectedValue(new Error('offline'));
  expect(await h.guard.backup()).toBe(false);
  expect(h.guard.backupDue()).toBe(true);
  await after(h, 47);
  expect(texts(h)).toEqual([
    expect.stringMatching(/backup.*\n.*script Google|backup su Google Drive/),
  ]);
});

it('alerts in the channel even without a Google script', async () => {
  const h = setup(false);
  expect(h.guard.backupDue()).toBe(false);
  expect(await h.guard.backup()).toBeUndefined();
  h.guard.sheetsCopied(false);
  await after(h, 2);
  expect(h.tell).toHaveBeenCalledTimes(1);
  expect(h.script.fetcher).not.toHaveBeenCalled();
});

it('waits for two in the morning, UTC', () => {
  expect(nextNight(0)).toBe(0);
  expect(nextNight(Date.UTC(2026, 0, 10, 1, 59))).toBe(Date.UTC(2026, 0, 10, 2));
  expect(nextNight(Date.UTC(2026, 0, 10, 2))).toBe(Date.UTC(2026, 0, 11, 2));
});
