import { ADMIN, ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { onPlex, series, upTo } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const YES = 'Sì, è questa';
type Chat = ReturnType<typeof askBot>;
const look = async (chat: Chat, from = ANNA) => {
  await chat.series('the bear', from);
  await chat.tap(YES, from);
};
const released = (...counts: number[]) => ({
  ...series,
  seasons: counts.map((episodes, index) => ({ season: index + 1, episodes })),
});
/** Su Plex ci sono le prime due stagioni; Anna ha chiesto la 3 e la 4, poi è uscita la 5. */
const newSeason = async () => {
  const chat = askBot();
  chat.world.matches = [series];
  chat.world.details = released(8, 10, 10, 10);
  chat.world.plex = onPlex({ 1: upTo(8), 2: upTo(10) });
  await look(chat);
  await chat.tap('Sì, chiedile');
  chat.world.details = released(8, 10, 10, 10, 8);
  return chat;
};

it('brings the new season to the admins when someone else joins', async () => {
  const chat = await newSeason();
  const old = chat.last(LOG).message_id;
  await look(chat, BRUNO);
  await chat.tap('Sì, chiedile', BRUNO);
  expect(chat.last(BRUNO).text).toContain('Ho chiesto le stagioni 3, 4 e 5 di The Bear');
  expect(chat.requests).toHaveLength(1);
  // Una scheda nuova, perché cambiare quella vecchia non avviserebbe nessuno.
  expect(chat.last(LOG).message_id).not.toBe(old);
  expect(chat.last(LOG).text).toContain('Chiesta da @anna e un’altra persona\n\nStagioni 3, 4 e 5');
  expect(chat.screen.find((item) => item.message_id === old)?.reply_markup).toMatchObject({
    inline_keyboard: [],
  });
  const cards = chat.screen.length;
  await chat.redeliver();
  expect(chat.screen.filter(({ chat: { id } }) => id === LOG)).toHaveLength(2);
  expect(chat.screen.length).toBeLessThanOrEqual(cards + 1);
  await chat.tap('✅ Aggiunto', ADMIN, LOG);
  expect(chat.last(BRUNO).text).toContain('Le stagioni 3, 4 e 5 di The Bear sono su Plex.');
});

it('offers the new season also to who asked for the others', async () => {
  const chat = await newSeason();
  await look(chat);
  expect(chat.last().text).toContain('Manca la 5.');
  await chat.tap('Sì, chiedi la stagione 5');
  expect(chat.requests).toHaveLength(2);
  expect(chat.last(LOG).text).toContain('stagione 5');
});

it('turns some seasons into the whole series when Plex cannot tell what is there', async () => {
  const chat = await newSeason();
  chat.world.plex = { status: 'unknown', reason: 'disabled' } as never;
  await look(chat, BRUNO);
  expect(chat.last(BRUNO).text).toContain('tutta la serie');
  expect(chat.last(LOG).text).toContain('Serie intera, stagioni uscite finora 5');
});

it('adds the new episodes to an open request, and says when they were already asked', async () => {
  const chat = askBot();
  chat.world.matches = [series];
  chat.world.plex = onPlex({ 1: upTo(8), 2: [1, 2, 4] });
  await look(chat);
  await chat.tap('No, manca qualcosa');
  await chat.tap('L’episodio 3, stagione 2');
  chat.world.plex = onPlex({ 1: upTo(8), 2: upTo(4) });
  const again = async () => {
    await look(chat);
    await chat.tap('No, manca qualcosa');
  };
  await again();
  await chat.tap('Episodi della stagione 2');
  expect(chat.last().text).toContain('Ho chiesto i nuovi episodi della stagione 2');
  expect(chat.requests).toHaveLength(1);
  expect(chat.last(LOG).text).toContain('la stagione in italiano (episodi non precisati)');
  await chat.redeliver();
  expect(chat.last().text).toContain('Ho chiesto i nuovi episodi della stagione 2');

  await again();
  expect(chat.buttons()).not.toContain('Episodi della stagione 2');
  await chat.tap('Un’altra stagione');
  await chat.tap('Stagione 2');
  await chat.tap('Sì, chiedi i nuovi episodi');
  expect(chat.last().text).toContain('Avevi già chiesto i nuovi episodi della stagione 2');
});
