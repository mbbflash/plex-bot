jest.mock('google-spreadsheet', () => ({ GoogleSpreadsheet: jest.fn() }));
jest.mock('google-auth-library', () => ({ JWT: jest.fn() }));

import * as template from '../src/bot/templates';
import { ADMIN, LOG, accessBot } from './support/access-bot';
import { accessUser } from './support/user-access';

const pending = accessUser('20', { status: 'pending', cardMessageId: 3 });

it('approves from the channel card once and opens the menu for the person', async () => {
  const test = accessBot({ users: [pending] });
  await test.pressInChannel(ADMIN, 'ac:approve:20');
  await test.pressInChannel(ADMIN, 'ac:approve:20');
  await test.pressInChannel(ADMIN, 'ac:deny:20');
  expect(test.users.get('20')).toMatchObject({ status: 'approved', decidedBy: '@nick1' });
  expect(test.sentTo(20)).toEqual([expect.stringContaining(template.accessApproved)]);
  expect(test.last('editMessageText')).toMatchObject({
    message_id: 3,
    text: expect.stringContaining('deciso da @nick1'),
    reply_markup: { inline_keyboard: [] },
  });
});

it('tells the person about a refusal', async () => {
  const test = accessBot({ users: [pending] });
  await test.pressInChannel(ADMIN, 'ac:deny:20');
  expect(test.sentTo(20)).toEqual([template.accessDenied()]);
});

it('ignores channel members who are not administrators', async () => {
  const test = accessBot({ users: [pending] });
  await test.pressInChannel(30, 'ac:approve:20');
  await test.press(30, 'au:approve:20:attesa:0');
  expect(test.users.get('20')?.status).toBe('pending');
});

it('lists ID and username in private and only links the panel from the channel', async () => {
  const test = accessBot({
    users: [accessUser('20'), accessUser('21', { name: undefined, username: undefined }), pending],
  });
  await test.post('/utenti');
  expect(test.sentTo(LOG)).toEqual(['La gestione degli utenti si apre in privato.']);
  expect(JSON.stringify(test.last('sendMessage'))).toContain('t.me/plex_bot?start=utenti');
  await test.write(ADMIN, '/start utenti');
  const [text] = test.sentTo(ADMIN);
  expect(text).toContain('Da Telegram · nessuno username · ID 21');
});

it('asks for confirmation, then excludes silently and can readmit', async () => {
  const test = accessBot({ users: [accessUser('20')] });
  await test.press(ADMIN, 'au:ask:20:attivi:0');
  expect(test.users.get('20')?.status).toBe('approved');
  expect(test.last('editMessageText')?.text).toContain('ID 20');
  await test.press(ADMIN, 'au:revoke:20:attivi:0');
  expect(test.users.get('20')?.status).toBe('revoked');
  expect(test.sentTo(20)).toEqual([]);
  await test.write(20, '/start');
  expect(test.sentTo(20)).toEqual([template.accessRevoked()]);
  await test.press(ADMIN, 'au:approve:20:esclusi:0');
  expect(test.users.get('20')?.status).toBe('approved');
});

it('does not let an administrator lock themselves out', async () => {
  const test = accessBot({ users: [accessUser('1')] });
  await test.press(ADMIN, 'au:revoke:1:attivi:0');
  expect(test.users.get('1')?.status).toBe('approved');
});

it('pages long lists with callbacks accepted by Telegram', async () => {
  const users = Array.from({ length: 20 }, (_, index) => accessUser(String(9_000_000_000 + index)));
  const test = accessBot({ users });
  await test.press(ADMIN, 'au:list:0:attivi:99');
  const view = test.last('editMessageText')!;
  expect(view.text).toContain('pagina 3 di 3');
  const data = [...JSON.stringify(view.reply_markup).matchAll(/"callback_data":"([^"]+)"/g)];
  expect(data.length).toBeGreaterThan(5);
  expect(data.every(([, value]) => Buffer.byteLength(value) <= 64)).toBe(true);
});

it('adds people from the Telegram picker, even if they never started the bot', async () => {
  const test = accessBot({ users: [accessUser('20', { status: 'revoked' }), accessUser('22')] });
  test.unreachable.add(21);
  await test.press(ADMIN, 'au:add:0:attivi:0');
  expect(JSON.stringify(test.last('sendMessage'))).toContain('request_users');
  await test.message(ADMIN, {
    users_shared: {
      request_id: 1,
      users: [
        { user_id: 20, first_name: 'Anna' },
        { user_id: 21, first_name: 'Luca', username: 'luca' },
        { user_id: 22, first_name: 'Sara' },
      ],
    },
  });
  expect(test.users.get('20')?.status).toBe('approved');
  expect(test.users.get('21')).toMatchObject({ status: 'approved', name: 'Luca' });
  const reply = test.sentTo(ADMIN).at(-1);
  expect(reply).toContain('https://t.me/plex_bot');
  expect(reply).toContain('aveva già l’accesso');
  test.unreachable.clear();
  await test.write(21, '/start');
  expect(test.sentTo(21).at(-1)).toContain('Che cosa cerchi?');
});

it('refuses shared people from someone who is not an administrator', async () => {
  const test = accessBot({ users: [accessUser('20')] });
  await test.message(20, { users_shared: { request_id: 1, users: [{ user_id: 21 }] } });
  expect(test.users.has('21')).toBe(false);
});
