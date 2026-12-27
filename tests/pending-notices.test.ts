import { resetSerialQueues } from '../src/domain/serial-queue';
import { requestNotificationEvents } from '../src/domain/request-notifications';
import { ADMIN, askBot, LOG } from './support/ask-bot';

const ID = '00000000-0000-4000-8000-000000000001';
const PEOPLE = Array.from({ length: 32 }, (_, index) => 100 + index);

/** Trentadue persone aspettano lo stesso film; Matteo lo chiude dal canale. */
const closed = async () => {
  const chat = askBot();
  await chat.write('/start');
  await chat.seed('requests', {
    request_id: ID,
    id: 'tt1160419',
    title: 'Dune',
    users: PEOPLE.join('&'),
    timestamp: '2026-12-01T00:00:00.000Z',
    chat_id: String(LOG),
    msg_id: '500',
    delivery_status: 'delivered',
  });
  await chat.redeliver({ restarted: true });
  const message = {
    message_id: 500,
    chat: { id: LOG, type: 'channel' as const },
    text: 'x',
    date: 1,
  };
  await chat.press({ message, data: `rq:${ID}:s` }, ADMIN);
  return chat;
};
const told = (chat: ReturnType<typeof askBot>) =>
  chat.screen.filter(({ chat: { id }, text }) => id >= 100 && text.includes('su Plex')).length;

it('tells everybody who waits for a title right away, once each', async () => {
  const chat = await closed();
  expect(told(chat)).toBe(5);
  const rounds: number[] = [];
  while ((await chat.bot.nextNotice()) !== undefined) {
    const before = chat.calls.length;
    await chat.bot.deliverNotices();
    rounds.push(chat.calls.length - before);
  }
  expect(rounds).toEqual([25, 2]);
  const receivers = chat.screen.map(({ chat: { id } }) => id).filter((id) => id >= 100);
  expect(receivers.toSorted()).toEqual(PEOPLE);
});

it('goes on after a restart without telling anybody twice', async () => {
  const chat = await closed();
  const send = chat.bot.api.sendMessage.bind(chat.bot.api);
  let left = 2;
  // Il processo si ferma mentre sta avvisando la terza persona.
  jest.spyOn(chat.bot.api, 'sendMessage').mockImplementation((...parts) => {
    left -= 1;
    return left < 0 ? new Promise(() => {}) : send(...parts);
  });
  void chat.bot.deliverNotices();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(told(chat)).toBe(7);
  resetSerialQueues();
  await chat.redeliver({ restarted: true });
  await chat.bot.deliverNotices();
  // Di chi era a metà non si sa se l'ha ricevuto: ci riprova il giro dei 30 minuti.
  expect(told(chat)).toBe(31);
  expect(new Set(chat.screen.map(({ chat: { id } }) => id).filter((id) => id >= 100)).size).toBe(
    31
  );
});

it('waits as long as Telegram asks, without counting a failed attempt', async () => {
  const chat = await closed();
  chat.bot.api.config.use(async (previous, method, payload, signal) =>
    method === 'sendMessage'
      ? {
          ok: false,
          error_code: 429,
          description: 'Too Many Requests',
          parameters: { retry_after: 20 },
        }
      : previous(method, payload, signal)
  );
  const before = Date.now();
  const calls = chat.calls.length;
  await chat.bot.deliverNotices();
  expect(chat.calls.length - calls).toBe(0);
  expect(await chat.bot.nextNotice()).toBeGreaterThanOrEqual(before + 20_000);
  const events = requestNotificationEvents(String(chat.requests[0].episode_events));
  expect(events.filter(({ attempts }) => attempts === 0)).toHaveLength(27);
});
