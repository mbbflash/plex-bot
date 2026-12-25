import { prepareRecoveryControl } from '../src/infrastructure/sql-recovery-control';
import { SqlTmdbSwitch } from '../src/infrastructure/sql-tmdb-switch';
import { accessBot, ADMIN } from './support/access-bot';
import { memoryDatabase } from './support/memory-database';

const LOGO = 'https://example.test/logo.png';
const PERSON = 42;
const setup = () => {
  const { database, rows } = memoryDatabase();
  const tmdb = new SqlTmdbSwitch(database);
  return { database, rows, tmdb, ...accessBot({ tmdb, tvAttributionLogoUrl: LOGO }) };
};
const labels = (payload?: Record<string, unknown>) =>
  (payload?.reply_markup as { inline_keyboard: { text: string }[][] } | undefined)?.inline_keyboard
    .flat()
    .map(({ text }) => text);

it('starts on, stores the choice and keeps the recovery row', async () => {
  const { database, rows, tmdb } = setup();
  await prepareRecoveryControl(database);
  expect(await tmdb.enabled()).toBe(true);
  await tmdb.set(false);
  await tmdb.set(false);
  expect(await new SqlTmdbSwitch(database).enabled()).toBe(false);
  await prepareRecoveryControl(database);
  expect(rows('bot_control')).toHaveLength(2);
  await tmdb.set(true);
  expect(await new SqlTmdbSwitch(database).enabled()).toBe(true);
  expect(rows('bot_control')).toHaveLength(2);
});

it('shows the state in private and changes it with one tap', async () => {
  const chat = setup();
  await chat.write(ADMIN, '/tmdb');
  expect(chat.last('sendMessage')?.text).toContain('TMDB è attivo');
  expect(labels(chat.last('sendMessage'))).toEqual(['Disattiva TMDB', 'Chiudi']);
  await chat.press(ADMIN, 'tm:off');
  await chat.press(ADMIN, 'tm:off');
  expect(await chat.tmdb.enabled()).toBe(false);
  expect(chat.last('editMessageText')?.text).toContain('TMDB è disattivato');
  expect(labels(chat.last('editMessageText'))).toEqual(['Attiva TMDB', 'Chiudi']);
  await chat.press(ADMIN, 'tm:on');
  expect(await chat.tmdb.enabled()).toBe(true);
  await chat.press(ADMIN, 'tm:close');
  expect(chat.last('deleteMessage')).toBeDefined();
});

it('refuses who is not an administrator', async () => {
  const chat = setup();
  await chat.write(PERSON, '/tmdb');
  await chat.press(PERSON, 'tm:off');
  expect(await chat.tmdb.enabled()).toBe(true);
  expect(chat.calls.some(({ payload }) => String(payload.text).includes('TMDB è'))).toBe(false);
});

it('only links to the private chat from the channel', async () => {
  const chat = setup();
  await chat.post('/tmdb');
  expect(JSON.stringify(chat.last('sendMessage'))).toContain('?start=tmdb');
  await chat.write(ADMIN, '/start tmdb');
  expect(chat.last('sendMessage')?.text).toContain('TMDB è attivo');
});

it('says when TMDB is not configured and offers no switch', async () => {
  const chat = accessBot();
  await chat.write(ADMIN, '/tmdb');
  expect(chat.last('sendMessage')?.text).toContain('non è configurato');
  expect(labels(chat.last('sendMessage'))).toEqual(['Chiudi']);
  await chat.press(ADMIN, 'tm:on');
  expect(chat.last('editMessageText')?.text).toContain('non è configurato');
});

it('credits TMDB in /about only while it is on', async () => {
  const chat = setup();
  await chat.tmdb.set(false);
  await chat.write(ADMIN, '/about');
  expect(chat.last('sendMessage')?.text).not.toContain('TMDB');
  expect(chat.last('sendPhoto')).toBeUndefined();
  await chat.tmdb.set(true);
  await chat.write(ADMIN, '/about');
  expect(chat.last('sendMessage')?.text).toContain('TMDB');
  expect(chat.last('sendPhoto')?.photo).toBe(LOGO);
});
