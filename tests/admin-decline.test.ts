import { parseAdminAction } from '../src/bot/admin-actions';
import { ADMIN, ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { film } from './support/ask-titles';
import { goalsCell, goalsFromCell } from '../src/domain/episode-goals';
import { callbackData } from './support/present-series';
import { makeGoal, setup } from './support/tv-admin';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const OLD = '11111111-1111-4111-a111-111111111111';

const requested = async (...people: number[]) => {
  const chat = askBot();
  chat.world.matches = [film()];
  for (const person of people) {
    await ask(chat, person);
  }
  return chat;
};
const ask = async (chat: ReturnType<typeof askBot>, person: number) => {
  await chat.film('dune', person);
  await chat.tap('Sì, è questo', person);
};
const card = (chat: ReturnType<typeof askBot>) => chat.screen.find((item) => item.chat.id === LOG)!;
const toasts = (chat: ReturnType<typeof askBot>) =>
  chat.calls
    .filter(({ method }) => method === 'answerCallbackQuery')
    .map(({ payload }) => payload.text);
const status = (chat: ReturnType<typeof askBot>) => chat.requests[0].status ?? '';

it('tells nobody until the refusal is confirmed', async () => {
  const chat = await requested(ANNA);
  const sent = chat.screen.length;
  const before = card(chat).text;
  await chat.tap('❌ Rifiuta', ADMIN, LOG);
  expect(card(chat).text).toBe(
    '🎬 Dune (2021)\nChiesto da @anna\n\nVuoi rifiutarla?\nLo scrivo subito a chi l’ha chiesta e non si può annullare.'
  );
  // In fondo, dove stava "Rifiuta", c'è "Indietro": un doppio tocco non conferma.
  expect(chat.buttons(LOG)).toEqual(['❌ Sì, rifiuta', '⬅️ Indietro']);
  await chat.tap('⬅️ Indietro', ADMIN, LOG);
  expect(card(chat).text).toBe(before);
  expect(chat.buttons(LOG)).toEqual(['✅ Aggiunto', '⏸️ In attesa', '❌ Rifiuta']);
  expect(chat.screen).toHaveLength(sent);
  expect(status(chat)).toBe('');
});

it('refuses once with repeated taps and with a second administrator', async () => {
  const chat = await requested(ANNA);
  const refuse = chat.button('❌ Rifiuta', LOG);
  const added = chat.button('✅ Aggiunto', LOG);
  await chat.press(refuse, ADMIN);
  await chat.press(refuse, ADMIN);
  expect(status(chat)).toBe('');
  const yes = chat.button('❌ Sì, rifiuta', LOG);
  await chat.press(yes, ADMIN);
  expect(status(chat)).toBe('declinata');
  expect(card(chat).text).toBe('❌ Dune (2021)\nRifiutato · chiesto da @anna');
  expect(chat.last().text).toContain('Non si può aggiungere');
  const sent = chat.screen.length;
  await chat.redeliver({ restarted: true });
  await chat.press(yes, ADMIN);
  await chat.press(added, ADMIN);
  expect(chat.screen).toHaveLength(sent);
  expect(status(chat)).toBe('declinata');
  expect(toasts(chat)).toContain('Fatto, lo dico a chi l’ha chiesto.');
  expect(toasts(chat).slice(-2)).toEqual(Array(2).fill('Era già chiusa, non ho cambiato nulla.'));
});

it('drops a confirmation when the request changed in the meantime', async () => {
  const chat = await requested(ANNA);
  await chat.tap('❌ Rifiuta', ADMIN, LOG);
  const yes = chat.button('❌ Sì, rifiuta', LOG);
  await ask(chat, BRUNO);
  expect(card(chat).text).toContain('Chiesto da @anna e un’altra persona');
  await chat.press(yes, ADMIN);
  expect(status(chat)).toBe('');
  expect(toasts(chat).at(-1)).toContain('Intanto è cambiata');
  expect(chat.buttons(LOG)).toContain('❌ Rifiuta');

  await chat.tap('❌ Rifiuta', ADMIN, LOG);
  const late = chat.button('❌ Sì, rifiuta', LOG);
  await chat.tap('⬅️ Indietro', ADMIN, LOG);
  await chat.tap('⏸️ In attesa', ADMIN, LOG);
  await chat.press(late, ADMIN);
  expect(status(chat)).toBe('attesa');
});

it('ignores a refusal from who does not run the channel', async () => {
  const chat = await requested(ANNA);
  await chat.tap('❌ Rifiuta', ADMIN, LOG);
  await chat.press(chat.button('❌ Sì, rifiuta', LOG), BRUNO);
  expect(status(chat)).toBe('');
});

it.each(['deny', `rq:${OLD}:d`])('keeps the button %s of an old card working', async (data) => {
  const chat = askBot();
  const text = 'Creatore: @anna\nRichiede: https://www.imdb.com/it/title/tt1160419/';
  await chat.bot.api.sendMessage(LOG, text);
  const message = card(chat);
  await chat.seed('requests', {
    request_id: OLD,
    id: 'imdb.com/title/tt1160419',
    madeby: 'anna',
    users: String(ANNA),
    timestamp: '2026-01-01T00:00:00.000Z',
    chat_id: String(LOG),
    msg_id: String(message.message_id),
    status: 'attesa',
  });
  await chat.press({ message: structuredClone(message), data }, ADMIN);
  expect(card(chat).text).toContain('Vuoi rifiutarla?');
  expect(status(chat)).toBe('attesa');
  await chat.tap('❌ Sì, rifiuta', ADMIN, LOG);
  expect(status(chat)).toBe('declinata');
  expect(card(chat).text).toBe('❌ Scheda IMDb tt1160419\nRifiutato · chiesto da @anna');
});

it('asks before closing a problem that cannot be fixed', async () => {
  const chat = await requested();
  const report = async (person: number) => {
    await chat.write('/aiuto', person);
    await chat.tap('Qualcosa non funziona', person);
    await chat.tap('Un titolo ha un problema', person);
    await chat.answer('dune', person);
    await chat.tap('Sì, è questo', person);
    await chat.tap('Non è in italiano', person);
  };
  await report(ANNA);
  expect(card(chat).text).toBe(
    '🔧 Dune\nNon è in italiano\n\nSegnalato da una persona\n📨 Da sistemare'
  );
  await chat.tap('❌ Non si può sistemare', ADMIN, LOG);
  expect(card(chat).text).toContain('Vuoi chiuderla così?');
  const stale = chat.button('❌ Sì, chiudi', LOG);
  await report(BRUNO);
  await chat.press(stale, ADMIN);
  expect(card(chat).text).toContain('Segnalato da 2 persone\n📨 Da sistemare');
  await chat.tap('❌ Non si può sistemare', ADMIN, LOG);
  await chat.tap('⬅️ Indietro', ADMIN, LOG);
  await chat.tap('⏸️ Ci vuole tempo', ADMIN, LOG);
  expect(card(chat).text).toContain('⏸️ Ci vuole tempo');
  await chat.tap('❌ Non si può sistemare', ADMIN, LOG);
  const yes = chat.button('❌ Sì, chiudi', LOG);
  await chat.press(yes, ADMIN);
  expect(card(chat).text).toBe('❌ Dune\nNon si può sistemare · non è in italiano');
  expect(chat.last().text).toContain('Non si può sistemare');
  const sent = chat.screen.length;
  card(chat).reply_markup = stale.message.reply_markup;
  await chat.press(yes, ADMIN);
  expect(chat.screen).toHaveLength(sent);
  expect(chat.buttons(LOG)).toEqual([]);
});

it('reads a confirmation only with its fingerprint', () => {
  expect(parseAdminAction(`rq:${OLD}:d`)).toEqual({ requestId: OLD, action: 'deny' });
  expect(parseAdminAction(`rq:${OLD}:d:0123456789ab`)?.scope).toBe('0123456789ab');
  expect(parseAdminAction(`rq:${OLD}:d:xyz`)).toBeUndefined();
  expect(parseAdminAction(`rq:${OLD}:s:0123456789ab`)).toBeUndefined();
});

it('refuses the season that was shown, not what others added later', async () => {
  const h = await setup([makeGoal('7', [1, 2])]);
  const confirmation = () => callbackData(h.panel()[3])[0].replace(/^tg:[^:]+:/, '');
  await h.click('deny');
  expect(h.panel()[2]).toContain('Vuoi rifiutarla?');
  const stale = confirmation();
  const row = await h.row();
  await h.store.updateRequest(row, {
    users: '7&8',
    episode_goals: goalsCell([...goalsFromCell(row.episode_goals), makeGoal('8', [3])]),
  });
  await h.click(stale);
  expect((await h.row()).status).toBe('');
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
  await h.click('deny');
  const yes = confirmation();
  await h.click(yes);
  await h.click(yes);
  expect((await h.row()).status).toBe('declinata');
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(2);
});
