import type { Transformer } from 'grammy';
import { isAddressedTo, labelChannelMessages } from '../src/bot/channel-label';
import { accessBot, ADMIN, LOG } from './support/access-bot';

const sent = async (method: string, payload: Record<string, unknown>) => {
  const previous = jest.fn().mockResolvedValue({ ok: true, result: true });
  const transform = labelChannelMessages('-100', 'Lambda') as unknown as (
    ...args: unknown[]
  ) => ReturnType<Transformer>;
  await transform(previous, method, payload, undefined);
  return previous.mock.calls[0][1];
};

it('signs only what is written in the shared channel', async () => {
  expect(await sent('sendMessage', { chat_id: -100, text: 'Ciao' })).toEqual({
    chat_id: -100,
    text: 'Ciao\n\nBot: Lambda',
  });
  expect(await sent('sendPhoto', { chat_id: '-100', caption: 'Foto' })).toMatchObject({
    caption: 'Foto\n\nBot: Lambda',
  });
  const buttons = { chat_id: -100, message_id: 1, reply_markup: {} };
  expect(await sent('editMessageReplyMarkup', buttons)).toEqual(buttons);
  const direct = { chat_id: 1, text: 'Ciao' };
  expect(await sent('sendMessage', direct)).toEqual(direct);
});

it.each([
  ['/utenti@Plex_Bot', true],
  ['/resend@plex_bot tt1', true],
  ['/utenti', false],
  ['/utenti@other_bot', false],
  [undefined, false],
])('knows whether %s is for it', (text, expected) => {
  expect(isAddressedTo({ text }, 'plex_bot')).toBe(expected);
});

it('answers in a shared channel only when named', async () => {
  const shared = accessBot({ label: 'Lambda' });
  await shared.post('/utenti');
  await shared.post('/utenti@other_bot');
  expect(shared.calls).toEqual([]);
  await shared.post('/utenti@plex_bot');
  expect(shared.sentTo(LOG)).toHaveLength(1);
  await shared.write(ADMIN, '/utenti');
  expect(shared.sentTo(ADMIN)).toHaveLength(1);
});

it('keeps answering every command when the channel is its own', async () => {
  const alone = accessBot();
  await alone.post('/utenti');
  expect(alone.sentTo(LOG)).toHaveLength(1);
});
