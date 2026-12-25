import { GrammyError, type Api } from 'grammy';
import { assertFreeBot, assertLogChannel } from '../scripts/staging-telegram';

const api = (methods: object) => methods as Api;

it('requires the bot to be an administrator of the channel before deploying', async () => {
  const getChatMember = jest.fn().mockResolvedValue({ status: 'administrator' });
  await assertLogChannel(api({ getChatMember }), '-100', 7);
  expect(getChatMember).toHaveBeenCalledWith('-100', 7);
  getChatMember.mockResolvedValue({ status: 'left' });
  await expect(assertLogChannel(api({ getChatMember }), '-100', 7)).rejects.toThrow(
    'not an administrator'
  );
  getChatMember.mockRejectedValue(
    new GrammyError(
      'failed',
      { ok: false, error_code: 400, description: 'Bad Request: chat not found' },
      'getChatMember',
      {}
    )
  );
  await expect(assertLogChannel(api({ getChatMember }), '1', 7)).rejects.toThrow(
    'chat not found); add the bot'
  );
});

it('does not move a webhook that belongs to another server', async () => {
  const getWebhookInfo = jest.fn().mockResolvedValue({ url: 'https://live.test' });
  await expect(assertFreeBot(api({ getWebhookInfo }), () => false)).rejects.toThrow(
    'already connected'
  );
  await expect(assertFreeBot(api({ getWebhookInfo }), () => true)).resolves.toBeUndefined();
});
