import { GrammyError, type Api } from 'grammy';
import { assertFreeBot, assertLogChannel, waitForWorker } from '../scripts/deploy-telegram';

jest.mock('node:timers/promises', () => ({ setTimeout: async () => {} }));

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

const answers = (withSecret: number[]) => {
  let sent = 0;
  return jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    if (!('x-telegram-bot-api-secret-token' in init!.headers!)) {
      return new Response('', { status: 401 });
    }
    const status = withSecret[Math.min(sent, withSecret.length - 1)];
    sent += 1;
    return new Response('', { status });
  });
};

describe('waitForWorker', () => {
  afterEach(() => jest.restoreAllMocks());

  it('starts counting again when the previous secret comes back', async () => {
    const fetcher = answers([401, 200, 200, 401, 200]);
    await waitForWorker('https://bot.example', 'segreto');
    // Quattro prove prima di ripartire, poi sette giuste; due chiamate per prova.
    expect(fetcher).toHaveBeenCalledTimes(22);
  });

  it('gives up when the new secret never arrives', async () => {
    answers([401]);
    await expect(waitForWorker('https://bot.example', 'segreto')).rejects.toThrow('not awake yet');
  });
});
