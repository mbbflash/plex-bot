import { goalsCell, goalsFromCell, newGoal } from '../src/domain/episode-goals';
import { validatedPlan } from '../scripts/database-source';
import { ADMIN, ANNA, BRUNO, LOG, askBot } from './support/ask-bot';

/**
 * Le schede ancora aperte nel canale quando si passa al bot nuovo: righe del foglio precedente,
 * importate, con i pulsanti che quel bot aveva pubblicato. Da togliere a passaggio concluso.
 */
const FILM = '11111111-1111-4111-a111-111111111111';
const SERIES = '22222222-2222-4222-a222-222222222222';
const goal = (user: number, episodes: number[]) =>
  newGoal({
    user: String(user),
    chat: user,
    episodes,
    language: 'it',
    generic: false,
    source: 'manual',
    observedAt: '2026-12-20T10:00:00.000Z',
  });
const row = (request_id: string, msg_id: string, extra: object) => ({
  request_id,
  msg_id,
  chat_id: String(LOG),
  id: 'imdb.com/title/tt0000001',
  madeby: 'anna',
  users: `${ANNA}`,
  timestamp: '2026-12-20T10:00:00.000Z',
  status: '',
  delivery_status: 'delivered',
  ...extra,
});
const film = (extra = {}) => row(FILM, '501', extra);
const series = (extra = {}) =>
  row(SERIES, '502', {
    season: '3',
    users: `${ANNA}&${BRUNO}`,
    episode_goals: goalsCell([goal(ANNA, [7, 8]), goal(BRUNO, [8])]),
    ...extra,
  });
const intents = JSON.stringify([
  {
    users: [`${ANNA}`],
    intent: {
      imdbId: 'tt0000001',
      season: 3,
      kind: 'missing-episodes',
      missing: [2],
      label: 'Episodi mancanti: E02',
      coverage: 'E01, E03',
      observedAt: '2026-12-20T10:00:00.000Z',
    },
  },
]);

const imported = async (request: Record<string, string>) => {
  const chat = askBot();
  await chat.write('/start');
  await chat.seed('requests', ...validatedPlan([request]));
  await chat.redeliver({ restarted: true });
  chat.calls.length = 0;
  const card = {
    message_id: Number(request.msg_id),
    chat: { id: LOG, type: 'channel' as const },
    date: 1,
    text: `imdb.com/title/tt0000001${request.season ? '\nStagione: S03' : ''}`,
  };
  /** Un pulsante della scheda, com'era o come il bot l'ha appena ridisegnata. */
  const press = (data: string, from = ADMIN) => chat.press({ message: card, data }, from);
  const drawn = () => {
    const edit = chat.calls.findLast(({ method }) => method === 'editMessageText')!.payload;
    expect(edit.message_id).toBe(card.message_id);
    return edit as { text: string; reply_markup: { inline_keyboard: never[][] } };
  };
  const button = (label: string) =>
    (drawn().reply_markup.inline_keyboard.flat() as { text: string; callback_data: string }[]).find(
      ({ text }) => text.includes(label)
    )!.callback_data;
  const told = (user: number) =>
    chat.calls
      .filter(({ method, payload }) => method === 'sendMessage' && Number(payload.chat_id) === user)
      .map(({ payload }) => String(payload.text));
  return { chat, press, drawn, button, told, saved: () => chat.requests[0] };
};

beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

it.each([`rq:${FILM}:s`, 'success'])('completes a film from the card with %s', async (data) => {
  const h = await imported(film());
  await h.press(data);
  expect(h.saved().status).toBe('completata');
  expect(h.told(ANNA)).toEqual([expect.stringContaining('È arrivata')]);
  expect(h.drawn().reply_markup.inline_keyboard).toEqual([]);
  await h.press(data);
  expect(h.told(ANNA)).toHaveLength(1);
});

it.each([
  [`rq:${FILM}:w`, `rq:${FILM}:d`],
  ['stall', 'deny'],
])('pauses, reconsiders and declines a film with %s and %s', async (wait, deny) => {
  const h = await imported(film());
  await h.press(wait);
  expect(h.saved().status).toBe('attesa');
  await h.press(deny);
  await h.press(h.button('Indietro'));
  expect(h.saved().status).toBe('attesa');
  await h.press(deny);
  await h.press(h.button('Sì'));
  expect(h.saved().status).toBe('declinata');
});

it('completes a season asked episode by episode', async () => {
  const h = await imported(series());
  await h.press(`tg:${SERIES}:all`);
  expect(h.saved().status).toBe('');
  await h.press(h.button('Conferma'));
  expect(h.saved().status).toBe('completata');
  expect(h.told(ANNA)).toHaveLength(1);
  expect(h.told(BRUNO)).toHaveLength(1);
});

it('checks Plex, pauses and picks episodes of one person', async () => {
  const h = await imported(series());
  await h.press(`tg:${SERIES}:check`);
  expect(h.drawn().text).toContain('Plex');
  await h.press(`tg:${SERIES}:pause`);
  expect(goalsFromCell(h.saved().episode_goals).map(({ status }) => status)).toEqual([
    'paused',
    'paused',
  ]);
  await h.press(`tg:${SERIES}:pick`);
  expect(h.drawn().reply_markup.inline_keyboard.length).toBeGreaterThan(1);
  await h.press(`tg:${SERIES}:back`);
  expect(h.button('Aggiunta tutta')).toBe(`tg:${SERIES}:all`);
  await h.press(`tg:${SERIES}:deny`);
  await h.press(h.button('Sì'));
  expect(h.saved().status).toBe('declinata');
});

it.each([{ legacy_verification: 'pending' }, { season_intents: intents }])(
  'keeps the earlier request of an imported season with %j',
  async (extra) => {
    const h = await imported(series(extra));
    await h.press(`tg:${SERIES}:all`);
    await h.press(h.button('Conferma'));
    expect(h.saved()).toMatchObject({ status: 'completata', legacy_verification: 'verified' });
  }
);

it('completes an imported season with the earlier buttons and intentions', async () => {
  const h = await imported(row(SERIES, '502', { season: '3', season_intents: intents }));
  await h.press(`rq:${SERIES}:s`);
  expect(h.saved().status).toBe('completata');
});

it('lets only administrators use the cards', async () => {
  const h = await imported(film());
  await h.press(`rq:${FILM}:s`, BRUNO);
  expect(h.saved().status).toBe('');
});

it.each([
  'movie:tt0000001',
  'series',
  'series-season:tt0000001:1',
  `sr:${FILM}`,
  `ss:${FILM}`,
  `tc:${FILM}:confirm`,
  `td:${FILM}`,
  'tl:tt0000001:3',
  `tu:${FILM}`,
  `tx:${FILM}`,
  'tv:options:tt0000001:3',
  'season:tt0000001:3',
  'requests:open:0',
  'retry movie',
  'qualcosa di mai visto',
])('answers the old button %s by starting again', async (data) => {
  const chat = askBot();
  const message = {
    message_id: 5,
    chat: { id: ANNA, type: 'private' as const },
    date: 1,
    text: 'x',
  };
  await chat.press({ message, data });
  expect(chat.last().text).toContain('Ricominciamo da qui');
  expect(chat.last().text).toContain('Che cosa cerchi?');
  expect(chat.requests).toEqual([]);
});
