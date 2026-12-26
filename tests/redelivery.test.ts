import { ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { film, onPlex, series, upTo } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const askedFilm = async () => {
  const chat = askBot();
  chat.world.matches = [film()];
  await chat.film('dune');
  await chat.tap('Sì, è questo');
  return chat;
};

/** Telegram ripete un update finché non riceve risposta, anche ore dopo e su un bot riavviato. */
describe.each([{ restarted: false }, { restarted: true }])('redelivery %j', (options) => {
  it('keeps one request and one card for the same tap', async () => {
    const chat = await askedFilm();
    await chat.redeliver(options);
    expect(chat.last().text).toContain('✅ Fatto!');
    expect(chat.requests).toHaveLength(1);
    expect(chat.requests[0].users).toBe(String(ANNA));
    expect(chat.screen.filter((item) => item.chat.id === LOG)).toHaveLength(1);
  });

  it('counts a person who joins only once', async () => {
    const chat = await askedFilm();
    await chat.film('dune', BRUNO);
    await chat.tap('Sì, è questo', BRUNO);
    await chat.redeliver(options);
    expect(chat.requests).toHaveLength(1);
    expect(chat.requests[0].users).toBe('7&8');
  });

  it('does not reopen a request closed in the meantime', async () => {
    const chat = await askedFilm();
    await chat.closeRequests();
    await chat.redeliver(options);
    expect(chat.requests).toHaveLength(1);
  });

  it('keeps one season request, open or closed', async () => {
    const chat = askBot();
    chat.world.matches = [series];
    chat.world.details = series;
    chat.world.plex = onPlex({ 1: upTo(8), 2: upTo(10), 3: upTo(10) });
    await chat.series('the bear');
    await chat.tap('Sì, è questa');
    await chat.tap('Sì, chiedi la stagione 4');
    await chat.redeliver(options);
    expect(chat.requests).toHaveLength(1);
    await chat.closeRequests();
    await chat.redeliver(options);
    expect(chat.requests).toHaveLength(1);
  });
});
