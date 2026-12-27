import type { Message } from 'grammy/types';
import { checkUsage } from '../scripts/deploy-services';
import { deployConfig, workerSecrets } from '../scripts/deploy-config';
import { handleLimitsCommand } from '../src/bot/handlers/limits-command-handler';
import type { HandlerDependencies } from '../src/bot/types';
import { Guard } from '../src/cloudflare/guard';
import { usageSummary, type LimitName, type Usage } from '../src/domain/free-limits';
import { BotDatabase } from '../src/infrastructure/bot-database';
import { readUsage, usageConfig } from '../src/infrastructure/cloudflare-usage';
import { localDatabase } from '../src/infrastructure/local-database';

const winter = Date.UTC(2026, 0, 10, 12);
const HOUR = 3_600_000;
const config = { account: 'a'.repeat(32), token: 't'.repeat(40) };

let now = winter;
beforeEach(() => {
  now = winter;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const usageOf = (values: Partial<Record<LimitName, number>> = {}): Usage => ({
  requests: { today: values.requests ?? 0, yesterday: 2_000 },
  activations: { today: values.activations ?? 0, yesterday: 900 },
  duration: { today: values.duration ?? 0, yesterday: 0 },
  rowsRead: { today: values.rowsRead ?? 0, yesterday: 0 },
  rowsWritten: { today: values.rowsWritten ?? 0, yesterday: 0 },
  storage: { today: values.storage ?? 0 },
});

const setup = () => {
  const sql = localDatabase();
  const tell = jest.fn(async (_text: string) => {});
  const usage = jest.fn(async () => usageOf());
  const create = () =>
    new Guard({
      sql,
      database: new BotDatabase(sql),
      tell,
      usage,
      webhook: async () => ({ url: 'x', pending_update_count: 0 }),
      now: () => now,
    });
  const check = async (values: Partial<Record<LimitName, number>>) => {
    usage.mockResolvedValueOnce(usageOf(values));
    tell.mockClear();
    await create().checkUsage();
    return tell.mock.calls.map(([text]) => text);
  };
  return { tell, usage, create, check };
};

it('tells each level once a day, even after a restart', async () => {
  const { check } = setup();
  expect(await check({ rowsWritten: 49_999 })).toEqual([]);
  expect(await check({ rowsWritten: 52_000 })).toEqual([
    'ℹ️ Consumo gratuito oltre la metà\n• Scritture nel database 52% (52.000 di 100.000)\n\nPer ora non serve fare nulla. Si azzera alle 01:00.',
  ]);
  expect(await check({ rowsWritten: 89_999 })).toEqual([]);
  const [alarm] = await check({ rowsWritten: 90_000 });
  expect(alarm).toMatch(/^🚨 Limite gratuito quasi finito\n• Scritture nel database 90%/);
  expect(await check({ rowsWritten: 95_000 })).toEqual([]);
  expect(await check({ rowsWritten: 120_000 })).toEqual([
    expect.stringMatching(/^⛔ Limite gratuito raggiunto[^]*riparte da solo/),
  ]);
  expect(await check({ rowsWritten: 130_000 })).toEqual([]);
  now += 12 * HOUR;
  expect(await check({ rowsWritten: 10 })).toEqual([]);
  expect(await check({ rowsWritten: 60_000 })).toHaveLength(1);
});

it('skips the lower level when the usage jumps and keeps limits apart', async () => {
  const { check } = setup();
  const [text, ...others] = await check({ requests: 93_000, duration: 6_600, storage: 2_600 });
  expect(others).toEqual([]);
  expect(text.match(/🚨|ℹ️/g)).toEqual(['🚨', 'ℹ️', 'ℹ️']);
  expect(text).toContain('6.600 di 13.000 GB-s');
  expect(text).toContain('lo spazio non si azzera da solo');
  expect(await check({ requests: 60_000, duration: 6_600, storage: 2_600 })).toEqual([]);
});

it('does not repeat the storage alert every day, only after it went down', async () => {
  const { check } = setup();
  expect(await check({ storage: 2_600 })).toHaveLength(1);
  now += 24 * HOUR;
  expect(await check({ storage: 2_600 })).toEqual([]);
  expect(await check({ storage: 2_400 })).toEqual([]);
  expect(await check({ storage: 2_600 })).toEqual([]);
  expect(await check({ storage: 1_000 })).toEqual([]);
  expect(await check({ storage: 2_600 })).toHaveLength(1);
});

it('tries again when the channel does not answer', async () => {
  const { check, tell } = setup();
  tell.mockRejectedValueOnce(new Error('offline'));
  await check({ requests: 91_000 });
  expect(await check({ requests: 91_000 })).toHaveLength(1);
  expect(await check({ requests: 91_000 })).toEqual([]);
});

it('says when it has been blind for six hours', async () => {
  const { create, usage, tell } = setup();
  usage.mockRejectedValue(new Error('refused'));
  await create().checkUsage();
  expect(tell).not.toHaveBeenCalled();
  now += 6 * HOUR;
  await create().checkUsage();
  expect(tell).toHaveBeenCalledWith(expect.stringContaining('token di Cloudflare'));
});

it('shows every limit, with the reset in Italian time', () => {
  const text = usageSummary(usageOf({ requests: 91_000, rowsRead: 10 }), Date.UTC(2026, 6, 1));
  expect(text).toContain('🔴 Richieste al bot 91% (ieri 2%)');
  expect(text).toContain('🟢 Letture dal database meno dell’1% (ieri 0%)');
  expect(text).toContain('🟢 Spazio del database 0%\n');
  expect(text).toContain('Si azzera alle 02:00');
});

const group = (date: string, sum: object) => ({ dimensions: { date }, sum });
const stored = (date: string, namespaceId: string, storedBytes: number) => ({
  dimensions: { date, namespaceId },
  max: { storedBytes },
});
const account = {
  workers: [group('2026-01-09', { requests: 5 }), group('2026-01-10', { requests: 7 })],
  objects: [group('2026-01-10', { requests: 9 })],
  activity: [group('2026-01-10', { duration: 1.5, rowsRead: 20, rowsWritten: 30 })],
  storage: [
    stored('2026-01-10', 'one', 2_000_000),
    stored('2026-01-09', 'one', 9_000_000),
    stored('2026-01-09', 'two', 1_000_000),
  ],
};
const answering = (body: unknown, status = 200) =>
  jest.fn(async (_url: unknown, _init?: RequestInit) => Response.json(body, { status }));
const answer = (found: unknown) => ({ data: { viewer: { accounts: [found] } }, errors: null });

it('reads the usage of the whole account with one call', async () => {
  const fetcher = answering(answer(account));
  expect(await readUsage(config, winter, fetcher as unknown as typeof fetch)).toEqual({
    requests: { today: 7, yesterday: 5 },
    activations: { today: 9, yesterday: 0 },
    duration: { today: 1.5, yesterday: 0 },
    rowsRead: { today: 20, yesterday: 0 },
    rowsWritten: { today: 30, yesterday: 0 },
    storage: { today: 3 },
  });
  const [[url, init]] = fetcher.mock.calls;
  expect(url).toBe('https://api.cloudflare.com/client/v4/graphql');
  expect(init).toMatchObject({ redirect: 'error' });
  expect(JSON.parse(String(init?.body)).variables).toEqual({
    account: config.account,
    from: '2026-01-09',
  });
});

it.each([
  ['a refused token', { data: null, errors: [{ message: 'not authorized' }] }, 200],
  ['an HTTP error', {}, 403],
  ['no account', { data: { viewer: { accounts: [] } } }, 200],
  ['a missing dataset', answer({ ...account, activity: undefined }), 200],
  ['a missing number', answer({ ...account, workers: [group('2026-01-10', {})] }), 200],
])('never takes %s for zero usage', async (_name, body, status) => {
  const fetcher = answering(body, status) as unknown as typeof fetch;
  await expect(readUsage(config, winter, fetcher)).rejects.toThrow();
});

it('never sends a malformed token', async () => {
  const fetcher = answering(answer(account));
  const broken = { ...config, token: 'two words' };
  await expect(readUsage(broken, winter, fetcher as unknown as typeof fetch)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it('uploads the token only when it is set and stops if it does not work', async () => {
  const values = {
    CLOUDFLARE_ACCOUNT_ID: config.account,
    TELEGRAM_BOT_TOKEN: '1:token',
    TELEGRAM_LOG_CHANNEL_ID: '-100',
  };
  const me = { id: 1, is_bot: true, first_name: 'Prova', username: 'prova_bot' };
  expect(usageConfig(values)).toBeUndefined();
  const refused = answering({}, 403) as unknown as typeof fetch;
  await checkUsage(deployConfig(values), refused);
  expect(refused).not.toHaveBeenCalled();
  const deploy = deployConfig({ ...values, CLOUDFLARE_ANALYTICS_TOKEN: config.token });
  expect(workerSecrets(deploy, me as Parameters<typeof workerSecrets>[1])).toMatchObject({
    CLOUDFLARE_ANALYTICS_TOKEN: config.token,
    CLOUDFLARE_ACCOUNT_ID: config.account,
  });
  await expect(checkUsage(deploy, refused)).rejects.toThrow('Account Analytics, Read');
});

const command = async (
  text: string,
  { usage = async () => usageOf(), chat = { id: -100, type: 'channel' }, status = 'member' } = {}
) => {
  const api = {
    getMe: async () => ({ username: 'plex_bot' }),
    getChatMember: async () => ({ status }),
    sendMessage: jest.fn(),
  };
  const dependencies = { api, usage, logChannel: '-100' } as unknown as HandlerDependencies;
  const author =
    chat.type === 'channel' ? { sender_chat: chat } : { from: { id: 7, is_bot: false } };
  const handled = await handleLimitsCommand({ text, chat, ...author } as Message, dependencies);
  return { handled, sent: api.sendMessage.mock.calls.map(([, message]) => message) };
};

it('answers /limiti only to administrators, in their channel', async () => {
  expect((await command('/limiti')).sent).toEqual([expect.stringMatching(/^📊/)]);
  expect((await command('/limiti@plex_bot')).sent).toHaveLength(1);
  expect((await command('/limiti@other_bot')).sent).toEqual([]);
  expect((await command('/limitini')).handled).toBe(false);
  const outside = await command('/limiti', { chat: { id: 7, type: 'private' } });
  expect(outside).toEqual({ handled: true, sent: [] });
  expect((await command('/limiti', { chat: { id: -100, type: 'supergroup' } })).sent).toEqual([]);
});

const failing = async () => Promise.reject(new Error('secret'));
it('explains when it cannot show the limits', async () => {
  const { sent } = await command('/limiti', { usage: failing });
  expect(sent).toEqual([expect.stringContaining('Riprova tra qualche minuto')]);
  const off = await command('/limiti', { usage: null as never });
  expect(off.sent).toEqual([expect.stringContaining('non è attivo')]);
});
