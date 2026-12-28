import { openList } from '../src/bot/open-list';
import type { RequestRecord } from '../src/domain/request';
import { ADMIN, ANNA, askBot, LOG } from './support/ask-bot';
import { film } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const request = (id: number, values: Partial<RequestRecord> = {}): RequestRecord => ({
  id: `tt${id}`,
  title: `Film ${id}`,
  madeby: 'anna',
  users: '7',
  timestamp: new Date(Date.now() - id * DAY).toISOString(),
  chat_id: '-1001234',
  msg_id: String(id),
  ...values,
});
const post = async (chat: ReturnType<typeof askBot>, text: string) =>
  chat.bot.handleUpdate({
    update_id: 900 + chat.screen.length,
    channel_post: {
      message_id: 1,
      date: 1,
      chat: { id: LOG, type: 'channel', title: 'Admin' },
      sender_chat: { id: LOG, type: 'channel', title: 'Admin' },
      text,
    },
  });

it('groups what waits for the admins and links every title to its card', () => {
  const issue = {
    id: 'i',
    kind: 'issue' as const,
    imdb: 'tt9',
    title: 'Interstellar',
    movie: true,
    season: 0,
    episodes: [],
    reason: 'audio' as const,
    note: '',
    users: [{ user: '7', chat: 7 }],
    status: 'active' as const,
    log: { chat: -1001234, message: 99 },
    events: [],
    actions: [],
  };
  const { text, entities } = openList(
    [
      request(3, { status: 'attesa', title: undefined, msg_id: undefined }),
      request(2, { season: 4, title: 'The Bear', users: '7&8&9' }),
      request(1, { title: 'Dune\nPart Three' }),
      request(5, { timestamp: 'boh', status: 'attesa' }),
    ],
    [issue, { ...issue, title: 'Alien', status: 'paused' }]
  );
  expect(text).toBe(
    [
      '📋 Da gestire',
      '',
      '📨 Nuove, 2',
      'Dune Part Three · da ieri',
      'The Bear, stagione 4 · da 2 giorni, 3 persone',
      '',
      '🔧 Problemi, 1',
      'Interstellar · non è in italiano',
      '',
      '⏸️ In attesa, 3',
      'Film 5',
      'tt3 · da 3 giorni',
      'Alien · non è in italiano',
      '',
      'Tocca un titolo per aprire la sua scheda.',
    ].join('\n')
  );
  const links = entities.flatMap((item) => (item.type === 'text_link' ? [item.url] : []));
  expect(links).toEqual([1, 2, 99, 5, 99].map((id) => `https://t.me/c/1234/${id}`));
});

it('splits a long list in pages that Telegram accepts', () => {
  const many = Array.from({ length: 60 }, (_, index) =>
    request(index + 1, { title: 'Titolo '.repeat(30), season: 12, users: '1&2&3' })
  );
  const buttons = (page: number) =>
    openList(many, [], page)
      .reply_markup.inline_keyboard.flat()
      .map((item) => item.text);
  const { text, entities } = openList(many, [], 0);
  expect(text.length).toBeLessThan(4096);
  expect(entities.length).toBeLessThan(100);
  expect(text).toContain('Da gestire, pagina 1 di 3\n\n📨 Nuove, 60\n');
  expect(buttons(0)).toEqual(['Pagina successiva ▶', '🔄 Aggiorna']);
  expect(buttons(1)).toEqual(['◀ Pagina precedente', 'Pagina successiva ▶', '🔄 Aggiorna']);
  // Una pagina che non c'è più porta all'ultima.
  expect(buttons(99)).toEqual(['◀ Pagina precedente', '🔄 Aggiorna']);
});

it('answers /aperte in the admin channel and refreshes the same message', async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  await post(chat, '/aperte');
  const list = chat.last(LOG);
  expect(list.text).toContain('📨 Nuove, 1\nDune · da oggi');
  await chat.tap('🔄 Aggiorna', ADMIN, LOG);
  expect(chat.calls.at(-1)?.payload.text).toBe('Non è cambiato nulla.');
  await chat.tap('🔄 Aggiorna', ANNA, LOG);
  expect(chat.calls.at(-1)?.payload.text).toMatch(/^Solo gli amministratori/);
  await chat.closeRequests();
  await chat.redeliver({ restarted: true });
  await chat.tap('🔄 Aggiorna', ADMIN, LOG);
  expect(list.text).toBe('📋 Da gestire\n\nNon c’è niente.');
});
