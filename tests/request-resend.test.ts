import type { Message } from 'grammy/types';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { buildApi, buildStore } from './support/present-series';

const request = {
  request_id: '11111111-1111-4111-a111-111111111111',
  id: 'imdb.com/title/tt1234567',
  madeby: 'alice',
  users: '7',
  timestamp: '2026-10-04T12:00:00Z',
  chat_id: '-100',
  msg_id: '100',
};
const message = {
  text: '/resend tt1234567',
  chat: { id: 7, type: 'private' },
  from: { id: 7 },
} as Message;

it('replaces the reference before invalidating the previous keyboard', async () => {
  const store = buildStore();
  store.getRow.mockResolvedValue({ ...request });
  const { api, methods } = buildApi();
  await createMessageHandler({ api, store, logChannel: '-100' })(message);
  expect(store.updateRequest).toHaveBeenCalledWith(
    expect.objectContaining({ request_id: request.request_id }),
    { chat_id: '-100', msg_id: '4321' }
  );
  expect(methods.editMessageReplyMarkup).toHaveBeenCalledWith(-100, 100, expect.any(Object));
  expect(store.updateRequest.mock.invocationCallOrder[0]).toBeLessThan(
    methods.editMessageReplyMarkup.mock.invocationCallOrder[0]
  );
  expect(methods.sendMessage.mock.calls[0][2]).not.toHaveProperty('reply_markup');
  expect(JSON.stringify(methods.editMessageText.mock.calls)).toContain(
    `rq:${request.request_id}:s`
  );
});

it('keeps the previous canonical reference when saving the new log fails', async () => {
  const store = buildStore();
  store.getRow.mockResolvedValue(request);
  store.updateRequest.mockRejectedValue(new Error('save failed'));
  const { api, methods } = buildApi();
  await expect(createMessageHandler({ api, store, logChannel: '-100' })(message)).rejects.toThrow(
    'save failed'
  );
  expect(methods.editMessageReplyMarkup).not.toHaveBeenCalled();
  expect(request.msg_id).toBe('100');
});
