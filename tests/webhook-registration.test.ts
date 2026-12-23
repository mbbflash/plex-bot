import { registerWebhook } from '../scripts/webhook-registration';

const api = (info: object) => ({
  getWebhookInfo: jest.fn().mockResolvedValue(info),
  setWebhook: jest.fn().mockResolvedValue(true),
});

it('adds the secret while keeping the registered URL and settings', async () => {
  const client = api({
    url: 'https://api.test/prod',
    max_connections: 1,
    allowed_updates: ['message'],
  });
  await registerWebhook(client, 'secret');
  expect(client.setWebhook).toHaveBeenCalledWith('https://api.test/prod', {
    secret_token: 'secret',
    max_connections: 1,
    allowed_updates: ['message', 'channel_post', 'callback_query'],
  });
});

it('refuses to register without a known endpoint', async () => {
  const client = api({ url: '' });
  await expect(registerWebhook(client, 'secret')).rejects.toThrow('no webhook URL');
  expect(client.setWebhook).not.toHaveBeenCalled();
});
