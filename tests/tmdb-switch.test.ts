import { prepareRecoveryControl } from '../src/infrastructure/sql-recovery-control';
import { SqlTmdbSwitch } from '../src/infrastructure/sql-tmdb-switch';
import { accessBot, ADMIN } from './support/access-bot';
import { accessUser } from './support/user-access';
import { memoryDatabase } from './support/memory-database';

const LOGO = 'https://example.test/logo.png';
const PERSON = 42;
const setup = () => {
  const users = [accessUser(String(PERSON))];
  const { database, rows } = memoryDatabase();
  const tmdb = new SqlTmdbSwitch(database);
  return { database, rows, tmdb, ...accessBot({ users, tmdb, tvAttributionLogoUrl: LOGO }) };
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

it('shows the state under the credits and changes it with one tap', async () => {
  const chat = setup();
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).toContain('TMDB è attivo');
  expect(labels(chat.last('sendMessage'))).toEqual(['Disattiva TMDB']);
  await chat.press(ADMIN, 'tm:off');
  await chat.press(ADMIN, 'tm:off');
  expect(await chat.tmdb.enabled()).toBe(false);
  expect(chat.last('editMessageText')?.text).toContain('TMDB è disattivato');
  expect(chat.last('editMessageText')?.text).not.toContain('• TMDB');
  expect(labels(chat.last('editMessageText'))).toEqual(['Attiva TMDB']);
  await chat.press(ADMIN, 'tm:on');
  await chat.press(ADMIN, 'tm:on');
  expect(await chat.tmdb.enabled()).toBe(true);
  expect(chat.last('editMessageText')?.text).toContain('• TMDB');
  // Un logo con /credits e uno alla riaccensione; il tocco ripetuto non ne aggiunge altri.
  expect(chat.calls.filter(({ method }) => method === 'sendPhoto')).toHaveLength(2);
});

it('shows the credits to everyone and the switch only to administrators', async () => {
  const chat = setup();
  await chat.write(PERSON, '/credits');
  expect(chat.last('sendMessage')?.text).toContain('• TMDB');
  expect(chat.last('sendMessage')?.text).not.toContain('amministratori');
  expect(labels(chat.last('sendMessage'))).toBeUndefined();
  await chat.press(PERSON, 'tm:off');
  expect(await chat.tmdb.enabled()).toBe(true);
  expect(chat.last('editMessageText')).toBeUndefined();
});

it('offers no switch when TMDB is not configured', async () => {
  const chat = accessBot();
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).not.toContain('TMDB');
  expect(labels(chat.last('sendMessage'))).toBeUndefined();
});

it('credits TMDB only while it is on', async () => {
  const chat = setup();
  await chat.tmdb.set(false);
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).not.toContain('• TMDB');
  expect(chat.last('sendPhoto')).toBeUndefined();
  await chat.tmdb.set(true);
  await chat.write(ADMIN, '/credits');
  expect(chat.last('sendMessage')?.text).toContain('• TMDB');
  expect(chat.last('sendPhoto')?.photo).toBe(LOGO);
});
