import type { CallbackQuery, Message } from 'grammy/types';
import { handleLogChannelCallback } from '../src/bot/handlers/log-channel-handler';
import { handleResendCommand } from '../src/bot/handlers/resend-command-handler';
import { handleTvIssueAdmin } from '../src/bot/tv-issues';
import type { ResolvedDependencies } from '../src/bot/types';
import { buildApi, buildStore } from './support/present-series';

const uuid = '11111111-1111-4111-a111-111111111111';
const setup = (member?: string) => {
  const store = buildStore();
  const { api, methods } = buildApi();
  if (member) {
    methods.getChatMember.mockResolvedValue({ status: member });
  } else {
    methods.getChatMember.mockRejectedValue(new Error('Telegram unavailable'));
  }
  const listTvState = jest.fn();
  const deps = { api, store: { ...store, listTvState }, logChannel: '-100' };
  return { deps: deps as unknown as ResolvedDependencies, store, methods, listTvState };
};
const press = (data: string): CallbackQuery =>
  ({
    id: 'q',
    data,
    from: { id: 99 },
    message: { chat: { id: -100, type: 'channel' }, message_id: 200, text: 'tt1234567' },
  }) as CallbackQuery;

describe.each(['member', 'left', undefined])('membership %s', (member) => {
  it.each([`rq:${uuid}:s`, 'success'])('cannot press the request button %s', async (data) => {
    const { deps, store, methods } = setup(member);
    await handleLogChannelCallback(press(data), deps);
    expect(store.getRow).not.toHaveBeenCalled();
    expect(methods.answerCallbackQuery).toHaveBeenCalledWith(
      'q',
      expect.objectContaining({ show_alert: true })
    );
  });

  it('cannot close a content issue', async () => {
    const { deps, methods, listTvState } = setup(member);
    await expect(handleTvIssueAdmin(press(`ti:${uuid}:resolved`), deps)).resolves.toBe(true);
    expect(listTvState).not.toHaveBeenCalled();
    expect(methods.editMessageText).not.toHaveBeenCalled();
  });

  it('cannot resend a log privately', async () => {
    const { deps, store, methods } = setup(member);
    const message = {
      text: '/resend tt1234567',
      chat: { id: 99, type: 'private' },
      from: { id: 99 },
    } as Message;
    await expect(handleResendCommand(message, deps)).resolves.toBe(true);
    expect(store.getRow).not.toHaveBeenCalled();
    expect(methods.sendMessage).toHaveBeenCalledWith(99, expect.stringContaining('riservato'));
  });
});

it('accepts resend as a post of the log channel, without a personal sender', async () => {
  const { deps, store, methods } = setup('member');
  const chat = { id: -100, type: 'channel' };
  const post = { text: '/resend tt1234567 S03', chat, sender_chat: chat } as Message;
  await handleResendCommand(post, deps);
  expect(store.getRow).toHaveBeenCalledWith({ id: 'imdb.com/title/tt1234567', season: 3 });
  expect(methods.getChatMember).not.toHaveBeenCalled();
});

it('ignores resend in unrelated groups, even from an administrator', async () => {
  const { deps, store, methods } = setup('administrator');
  const message = {
    text: '/resend tt1234567',
    chat: { id: -200, type: 'supergroup' },
    from: { id: 99 },
  } as Message;
  await handleResendCommand(message, deps);
  expect(store.getRow).not.toHaveBeenCalled();
  expect(methods.sendMessage).not.toHaveBeenCalled();
});
