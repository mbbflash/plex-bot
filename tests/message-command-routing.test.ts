import type { Message } from 'grammy/types';
import { createMessageHandler } from '../src/bot/handlers/message-handler';
import { buildApi, buildStore, plexResult } from './support/present-series';

const prompts = [
  undefined,
  'Ok, qual è il titolo del film?',
  'Ok, qual è il titolo della serie TV?',
  'Quale stagione vuoi richiedere per imdb.com/title/tt1234567?',
  'Non riconosco la stagione.\n\nQuale stagione vuoi richiedere per imdb.com/title/tt1234567?',
];
const message = (text: string, prompt?: string): Message =>
  ({
    text,
    chat: { id: 7, type: 'private' },
    from: { id: 7 },
    ...(prompt ? { reply_to_message: { text: prompt, from: { is_bot: true } } } : {}),
  }) as Message;

const setup = (donationUrl?: string) => {
  const store = buildStore();
  const { api, methods } = buildApi();
  const findContent = jest.fn().mockResolvedValue('tt1234567');
  const plex = plexResult({ status: 'absent' });
  const plexStatus = { check: jest.fn().mockResolvedValue('up') };
  const handler = createMessageHandler({
    api,
    store,
    logChannel: '-100',
    findContent,
    plex,
    plexStatus,
    donationUrl,
  });
  return { handler, store, methods, findContent, plex, plexStatus };
};

describe.each(prompts)('commands with prompt %s', (prompt) => {
  it.each([
    '/start',
    '/HELP@plex_bot',
    '/matflixstatus',
    '/RICHIESTE@plex_bot',
    '/dona',
    '/resend tt1234567 S03',
    '/resend tt1234567 tre',
    '/inesistente',
    '/credits',
    '/about',
  ])('routes %s before interpreting replies', async (command) => {
    const { handler, store, methods, findContent, plex, plexStatus } = setup(
      'https://example.test/dona'
    );
    await handler(message(command, prompt));
    expect(findContent).not.toHaveBeenCalled();
    expect(plex.find).not.toHaveBeenCalled();
    if (/richieste/i.test(command)) {
      expect(store.getRowsByUser).toHaveBeenCalledWith(7);
    } else if (command.includes('matflixstatus')) {
      expect(plexStatus.check).toHaveBeenCalledTimes(1);
    } else if (command.endsWith('S03')) {
      expect(store.getRow).toHaveBeenCalledWith({ id: 'imdb.com/title/tt1234567', season: 3 });
    } else if (command.endsWith('tre')) {
      expect(store.getRow).not.toHaveBeenCalled();
      expect(methods.sendMessage).not.toHaveBeenCalled();
    } else if (['/credits', '/about'].includes(command)) {
      expect(methods.sendMessage).toHaveBeenCalledWith(
        7,
        expect.stringContaining('Matflix bot ver'),
        expect.anything()
      );
    } else {
      const expected = /start|help/i.test(command)
        ? 'Quale tipo'
        : command === '/dona'
          ? 'PayPal'
          : 'Non riconosco';
      expect(JSON.stringify(methods.sendMessage.mock.calls)).toContain(expected);
    }
  });
});

it('opens the configured donation page and hides the command without one', async () => {
  const configured = setup('https://example.test/dona');
  await configured.handler(message('/dona'));
  expect(JSON.stringify(configured.methods.sendMessage.mock.calls)).toContain(
    'https://example.test/dona'
  );
  const missing = setup();
  await missing.handler(message('/dona'));
  const reply = JSON.stringify(missing.methods.sendMessage.mock.calls);
  expect(reply).toContain('Non riconosco');
  expect(reply).not.toContain('PayPal');
});

it.each(['Face/Off', '/non-comando'])(
  'keeps ordinary titles such as %s searchable',
  async (title) => {
    const { handler, findContent } = setup();
    await handler(message(title, prompts[1]));
    expect(findContent).toHaveBeenCalledWith(title, 'movie');
  }
);

it.each(['3', 'S03', 'stagione 3', 'S00'])('keeps season input %s', async (input) => {
  const { handler, plex, findContent } = setup();
  await handler(message(input, prompts[3]));
  expect(plex.find).toHaveBeenCalledWith('tt1234567', 'series', undefined);
  expect(findContent).not.toHaveBeenCalled();
});
