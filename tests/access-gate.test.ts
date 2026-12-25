jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));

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
  expect(test.sentTo(20)).toEqual([template.accessRequested, template.accessPending]);
});

it.each(['/richieste', '/resend tt1234567', '/dona', '/utenti', 'testo libero', 'Film', 'Annulla'])(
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
  expect(test.sentTo(20)).toEqual([template.start]);
  expect(test.users.get('20')).toMatchObject({ status: 'approved', username: 'nick20' });
});

it('admits a channel administrator without approval', async () => {
  const test = accessBot();
  await test.write(ADMIN, '/start');
  expect(test.sentTo(ADMIN)).toEqual([template.start]);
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
