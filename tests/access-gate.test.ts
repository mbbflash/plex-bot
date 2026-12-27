jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));

import type { Transformer } from 'grammy';
import * as template from '../src/bot/templates';
import { ADMIN, LOG, accessBot } from './support/access-bot';
import { accessUser, memoryUserAccess } from './support/user-access';

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it('asks Matteo once and answers the newcomer without opening the bot', async () => {
  const test = accessBot();
  await test.write(20, '/start');
  await test.write(20, '/start');
  expect(test.users.get('20')).toMatchObject({ status: 'pending', username: 'nick20' });
  expect(test.sentTo(LOG)).toEqual([expect.stringContaining('ID: 20')]);
  expect(test.sentTo(20)).toEqual([template.accessAskName, template.accessPending]);
});

it.each(['/richieste', '/resend tt1234567', '/dona', '/utenti'])(
  'blocks %s before approval',
  async (text) => {
    const test = accessBot({ users: [accessUser('20', { status: 'pending', cardMessageId: 3 })] });
    await test.write(20, text);
    expect(test.sentTo(20)).toEqual([template.accessPending]);
    expect(test.requests.getRowsByUser).not.toHaveBeenCalled();
    expect(test.requests.getRow).not.toHaveBeenCalled();
  }
);

it('blocks replies to earlier prompts', async () => {
  const test = accessBot({ users: [accessUser('20', { status: 'revoked' })] });
  await test.message(20, {
    text: 'Matrix',
    reply_to_message: {
      message_id: 1,
      date: 1,
      chat: { id: 20, type: 'private' },
      from: { id: 99, is_bot: true, first_name: 'Bot' },
      text: 'Ok, qual è il titolo del film?',
    },
  });
  expect(test.sentTo(20)).toEqual([template.accessRevoked()]);
});

it.each([
  'movie:tt1234567',
  'start:new',
  'sr:token',
  'series-season:tt1234567:1',
  'au:approve:20:attesa:0',
  'ac:approve:20',
])('blocks the button %s for someone who was excluded', async (data) => {
  const test = accessBot({ users: [accessUser('20', { status: 'revoked' })] });
  await test.press(20, data);
  expect(test.last('answerCallbackQuery')).toMatchObject({ show_alert: true });
  expect(test.sentTo(20)).toEqual([]);
  expect(test.requests.saveRequest).not.toHaveBeenCalled();
  expect(test.users.get('20')?.status).toBe('revoked');
});

it('keeps every popup within the Telegram limit', () => {
  for (const text of [
    template.accessRequested,
    template.accessRegistered,
    template.accessPending,
    template.accessDenied(),
    template.accessRevoked(),
  ]) {
    expect(text.length).toBeLessThanOrEqual(200);
  }
});

it('lets approved people through and follows username changes', async () => {
  const test = accessBot({ users: [accessUser('20', { username: 'vecchio' })] });
  await test.write(20, '/start');
  expect(test.sentTo(20)).toEqual([expect.stringContaining('Che cosa cerchi?')]);
  expect(test.users.get('20')).toMatchObject({ status: 'approved', username: 'nick20' });
});

it('admits a channel administrator without approval', async () => {
  const test = accessBot();
  await test.write(ADMIN, '/start');
  expect(test.sentTo(ADMIN)).toEqual([expect.stringContaining('Che cosa cerchi?')]);
  expect(test.sentTo(LOG)).toEqual([]);
});

it('does not open access requests from groups', async () => {
  const test = accessBot();
  await test.message(20, { text: '/start', chat: { id: -7, type: 'group', title: 'Amici' } });
  await test.message(20, { text: 'ciao', chat: { id: -7, type: 'group', title: 'Amici' } });
  expect(test.sentTo(-7)).toEqual([template.accessPrivateOnly]);
  expect(test.users.size).toBe(0);
});

it('stays closed when the archive is unavailable', async () => {
  const access = memoryUserAccess().store;
  access.get = async () => {
    throw new Error('Sheets down');
  };
  const test = accessBot({ access });
  await expect(test.write(20, '/start')).rejects.toThrow('Sheets down');
  await expect(test.press(20, 'movie:tt1234567')).rejects.toThrow('Sheets down');
  expect(test.sentTo(20)).toEqual([]);
  expect(test.requests.saveRequest).not.toHaveBeenCalled();
});

it('retries a card the channel did not receive', async () => {
  const test = accessBot();
  test.unreachable.add(LOG);
  await test.write(20, '/start');
  expect(test.sentTo(20)).toEqual([template.accessRegistered]);
  test.unreachable.clear();
  await test.bot.recoverLogs();
  await test.bot.recoverLogs();
  expect(test.users.get('20')?.cardMessageId).toEqual(expect.any(Number));
  expect(test.sentTo(LOG)).toHaveLength(2);
});

it('answers someone without access only a few times', async () => {
  const test = accessBot({ users: [accessUser('20', { status: 'pending', cardMessageId: 3 })] });
  for (let count = 0; count < 15; count++) {
    await test.write(20, '/start');
    await test.press(20, 'start:new');
  }
  expect(test.sentTo(20).length).toBeLessThanOrEqual(6);
  expect(test.calls.length).toBeLessThanOrEqual(6);
  await test.write(21, '/start');
  expect(test.sentTo(21)).toEqual([template.accessAskName]);
});

it('drops a flood from an approved person before any work', async () => {
  const test = accessBot({ users: [accessUser('20')] });
  for (let count = 0; count < 60; count++) {
    await test.write(20, '/start');
  }
  expect(test.sentTo(20)).toHaveLength(40);
});

it('does not make Telegram repeat a message when the sender blocked the bot', async () => {
  const test = accessBot({ users: [accessUser('20'), accessUser('21', { status: 'revoked' })] });
  test.unreachable.add(20).add(21);
  await expect(test.write(20, '/start')).resolves.toBeUndefined();
  await expect(test.write(21, '/start')).resolves.toBeUndefined();
});

it('withdraws the automatic access of someone who no longer runs the channel', async () => {
  const automatic = { decidedBy: 'amministratore del canale' };
  const test = accessBot({
    users: [accessUser('20', automatic), accessUser('21'), accessUser(String(ADMIN), automatic)],
  });
  await test.write(20, '/start');
  await test.write(21, '/start');
  await test.write(ADMIN, '/start');
  expect(test.users.get('20')?.status).toBe('pending');
  expect(test.sentTo(LOG)).toEqual([expect.stringContaining('ID: 20')]);
  expect(test.users.get('21')?.status).toBe('approved');
  expect(test.users.get(String(ADMIN))?.status).toBe('approved');
});

it('keeps the automatic access while Telegram does not answer', async () => {
  const test = accessBot({
    users: [accessUser('20', { decidedBy: 'amministratore del canale' })],
  });
  test.bot.api.config.use((async (previous, method, payload, signal) =>
    method === 'getChatMember'
      ? { ok: false, error_code: 502, description: 'Bad Gateway' }
      : previous(method, payload, signal)) as Transformer);
  await test.write(20, '/start');
  expect(test.users.get('20')?.status).toBe('approved');
});

it('publishes at most twenty new access cards each hour', async () => {
  const test = accessBot();
  for (let id = 100; id < 125; id += 1) {
    await test.write(id, '/start');
  }
  expect(test.sentTo(LOG)).toHaveLength(20);
  expect(test.users.get('124')?.status).toBe('pending');
  expect(test.users.get('124')?.cardMessageId).toBeUndefined();
  expect(test.sentTo(124)).toEqual([template.accessRegistered]);
});

it('ignores the posts of any other channel', async () => {
  const test = accessBot();
  const chat = { id: -555, type: 'channel' as const, title: 'Altro' };
  await test.bot.handleUpdate({
    update_id: 900,
    channel_post: { message_id: 1, date: 1, chat, sender_chat: chat, text: '/credits' },
  });
  expect(test.calls).toEqual([]);
});
