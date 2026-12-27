import { AlarmJobs, FAST_RECOVERY_MS } from '../src/cloudflare/alarm-jobs';
import { operationName } from '../src/bot/operation-name';
import { savedInventory } from '../src/cloudflare/saved-inventory';
import { createSerialQueue } from '../src/domain/serial-queue';
import { loadInventory, saveInventory } from '../src/infrastructure/plex-inventory';
import { localDatabase } from '../src/infrastructure/local-database';
import type { Update } from 'grammy/types';

jest.mock('../src/cloudflare/bot-object', () => ({ PlexBotObject: jest.fn() }));
import worker from '../src/cloudflare/worker';

const secret = 's'.repeat(40);
const stub = () => ({
  update: jest.fn(),
  recover: jest.fn(),
  maintain: jest.fn(),
  restart: jest.fn(async () => Promise.reject(new Error('aborted'))),
  resume: jest.fn(),
});
/** Solo lo spazio dei nomi europeo consegna un bot. */
const european = (bot: ReturnType<typeof stub>) => ({
  jurisdiction: (_name: 'eu') => ({ idFromName: (id: string) => id, get: () => bot }),
});
const name = (update: object) => operationName(update as Update);
const copy = (ratingKey: string) => ({ ratingKey, libraryId: '1', libraryTitle: 'Film' });

it('lets only authenticated posts reach the bot', async () => {
  const bot = stub();
  const env = { BOT: european(bot), TELEGRAM_WEBHOOK_SECRET: secret };
  const call = (headers: Record<string, string>, method = 'POST') =>
    worker.fetch(
      new Request('https://bot.test/', {
        method,
        headers,
        ...(method === 'POST' && { body: '{}' }),
      }),
      env
    );
  const valid = { 'x-telegram-bot-api-secret-token': secret };
  expect((await call({})).status).toBe(401);
  expect((await call({ 'x-telegram-bot-api-secret-token': 'x' })).status).toBe(401);
  expect((await call(valid, 'GET')).status).toBe(401);
  expect(bot.update).not.toHaveBeenCalled();
  expect((await call(valid)).status).toBe(200);
  expect(bot.update).toHaveBeenCalledWith('{}');
  await worker.scheduled({}, env);
  expect(bot.recover).toHaveBeenCalledTimes(1);
});

it('leaves everything to the other server while it is waiting', async () => {
  const bot = stub();
  bot.maintain.mockResolvedValue({ report: { ok: true }, restart: false });
  const maintenance = 'm'.repeat(40);
  const env = {
    BOT: european(bot),
    TELEGRAM_WEBHOOK_SECRET: secret,
    MAINTENANCE_SECRET: maintenance,
    BOT_STANDBY: 'true',
  };
  const post = (path: string, value: string) =>
    worker.fetch(
      new Request(`https://bot.test${path}`, {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': value },
        body: '{}',
      }),
      env
    );
  expect((await post('/', 'x')).status).toBe(401);
  expect((await post('/', secret)).status).toBe(503);
  await worker.scheduled({}, env);
  expect(bot.update).not.toHaveBeenCalled();
  expect(bot.recover).not.toHaveBeenCalled();
  expect((await post('/maintenance', maintenance)).status).toBe(200);
});

it('shares one alarm between jobs and keeps the earliest', async () => {
  let now = 1_000_000;
  const alarm = { setAlarm: jest.fn(), deleteAlarm: jest.fn() };
  const storage = { sql: localDatabase(), ...alarm };
  const jobs = new AlarmJobs(storage, () => now);
  await jobs.setEnabled(true);
  await jobs.schedule('sheets-copy', now + 1_000);
  expect(alarm.setAlarm).toHaveBeenLastCalledWith(now + 1_000);
  await jobs.schedule('sheets-copy', now + 9_000);
  now += 1_000;
  // Un riavvio non perde i lavori in attesa.
  const restarted = new AlarmJobs(storage, () => now);
  expect(await restarted.takeNext()).toBe('sheets-copy');
  expect(alarm.setAlarm).toHaveBeenLastCalledWith(1_000_000 + FAST_RECOVERY_MS);
  await restarted.kick();
  expect(await restarted.takeNext()).toBe('fast-recovery');
  await restarted.setEnabled(false);
  expect(alarm.deleteAlarm).toHaveBeenCalled();
});

it('names operations without personal data', () => {
  expect(name({ message: { text: '/start abc123' } })).toBe('/start');
  expect(name({ message: { text: 'Titolo privato' } })).toBe('testo');
  expect(name({ callback_query: { data: 'movie:tt123' } })).toBe('pulsante movie');
  expect(name({ callback_query: { data: 'a:q:m:tt123' } })).toBe('pulsante ask movie');
  expect(name({ callback_query: { data: 'a:r:-:-' } })).toBe('pulsante requests');
  expect(name({ callback_query: { data: '123' } })).toBe('pulsante altro');
  expect(name({})).toBe('altro');
});

it('restores the Plex inventory until it expires', () => {
  const storage = savedInventory(localDatabase());
  expect(loadInventory(storage, 0, 'casa')).toBeUndefined();
  const value = {
    movie: new Map([['tt1', [{ ...copy('1'), addedAt: new Date(5) }, copy('2')]]]),
    series: new Map(),
  };
  saveInventory(storage, { value, expiresAt: 100 }, 'casa');
  expect(loadInventory(storage, 99, 'altro server')).toBeUndefined();
  expect(loadInventory(storage, 99, 'casa')).toEqual({ value, expiresAt: 100 });
  expect(loadInventory(storage, 100, 'casa')).toBeUndefined();
});

it('frees a queue whose last operation will never finish', async () => {
  const queue = createSerialQueue();
  void queue(() => new Promise(() => {}));
  queue.reset();
  await expect(queue(async () => 'ok')).resolves.toBe('ok');
});
