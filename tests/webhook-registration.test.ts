import { assertOwnWebhook, registerWebhook } from '../scripts/webhook-registration';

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
  await registerWebhook(client, 'secret', 'https://api.test/prod/');
  expect(client.setWebhook).toHaveBeenCalledWith('https://api.test/prod', {
    secret_token: 'secret',
    max_connections: 1,
    allowed_updates: ['message', 'channel_post', 'callback_query'],
  });
});

it('refuses to register without a known endpoint', async () => {
  const client = api({ url: '' });
  await expect(registerWebhook(client, 'secret', 'https://api.test/prod')).rejects.toThrow(
    'no webhook URL'
  );
  expect(client.setWebhook).not.toHaveBeenCalled();
});

it('never gives the secret to an address that is not the deployed one', async () => {
  const client = api({ url: 'https://elsewhere.test/prod' });
  await expect(registerWebhook(client, 'secret', 'https://api.test/prod')).rejects.toThrow(
    'different address'
  );
  expect(client.setWebhook).not.toHaveBeenCalled();
  expect(() => assertOwnWebhook('', 'https://api.test/prod')).toThrow('different address');
});
