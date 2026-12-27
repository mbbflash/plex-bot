import { localDatabase } from '../src/infrastructure/local-database';
import { SqlPresentNotices } from '../src/infrastructure/sql-present-notices';
import { ANNA, askBot, BRUNO, LOG } from './support/ask-bot';
import { film, filmOnPlex, onPlex, series, upTo } from './support/ask-titles';

jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));

const complete = onPlex({ 1: upTo(8), 2: upTo(10), 3: upTo(10), 4: upTo(10) });
const setup = () => {
  const chat = askBot();
  const notices = () => chat.screen.filter((item) => item.chat.id === LOG);
  const dune = async (from = ANNA) => {
    chat.world.matches = [film()];
    chat.world.plex = filmOnPlex;
    await chat.film('dune', from);
    await chat.tap('Sì, è questo', from);
  };
  const bear = async () => {
    chat.world.matches = [series];
    chat.world.details = series;
    chat.world.plex = complete;
    await chat.series('the bear');
    await chat.tap('Sì, è questa');
  };
  return { chat, notices, dune, bear };
};

const title = (id: number) => ({ user: 7, imdb: `tt${id}` });

afterEach(() => jest.restoreAllMocks());

it('tells the admins, silently and after the answer, who was looking for a film on Plex', async () => {
  const { chat, notices, dune } = setup();
  await dune();
  expect(notices()).toEqual([
    expect.objectContaining({
      text: '👀 Dune (2021)\nLo cercava @anna · c’è già su Plex',
      disable_notification: true,
      link_preview_options: { is_disabled: true },
    }),
  ]);
  expect(notices()[0].reply_markup).toBeUndefined();
  expect(chat.screen.at(-1)).toBe(notices()[0]);
  expect(chat.requests).toHaveLength(0);
});

it('does not repeat itself for the same person and title', async () => {
  const { chat, notices, dune } = setup();
  await dune();
  await chat.redeliver({ restarted: true });
  await dune();
  expect(notices()).toHaveLength(1);
  await dune(BRUNO);
  expect(notices()).toHaveLength(2);
});

it('tells about a complete series and names people without a username', async () => {
  const { chat, notices, bear } = setup();
  chat.world.username = undefined;
  await bear();
  expect(notices().map(({ text }) => text)).toEqual([
    '👀 The Bear (2022)\nLa cercava Nome7 (ID 7) · c’è già tutta su Plex',
  ]);
});

it('tells about a season only when that season is out and on Plex', async () => {
  const { chat, notices } = setup();
  const pick = async (released: boolean) => {
    // Senza l'elenco delle stagioni uscite il bot chiede che cosa manca; intanto la 5 arriva.
    chat.world.details = { ...series, seasons: undefined };
    chat.world.matches = [series];
    chat.world.plex = complete;
    await chat.series('the bear');
    await chat.tap('Sì, è questa');
    await chat.tap('No, manca qualcosa');
    chat.world.plex = onPlex({ 4: upTo(10), 5: upTo(8) });
    chat.world.details = released ? { ...series, seasons: [{ season: 5, episodes: 8 }] } : series;
    await chat.tap('La stagione 5');
  };
  await pick(false);
  expect(chat.last().text).toContain('Non so se ne sono usciti altri');
  expect(notices()).toHaveLength(0);
  await pick(true);
  expect(notices().map(({ text }) => text)).toEqual([
    '👀 The Bear (2022) · stagione 5\nLa cercava @anna · c’è già su Plex',
  ]);
});

it('says nothing when Plex does not have the film or does not answer', async () => {
  for (const plex of [{ status: 'absent' }, { status: 'unknown', reason: 'timeout' }] as const) {
    const { chat, notices } = setup();
    chat.world.matches = [film()];
    chat.world.plex = plex;
    await chat.film('dune');
    await chat.tap('Sì, è questo');
    expect(notices().some(({ text }) => text.includes('cercava'))).toBe(false);
  }
});

it('hides a failure from the person and tries again next time', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const { chat, notices, dune } = setup();
  chat.bot.api.config.use((previous, method, payload, signal) => {
    if (failing && 'chat_id' in payload && Number(payload.chat_id) === LOG) {
      throw new Error('offline');
    }
    return previous(method, payload, signal);
  });
  let failing = true;
  await dune();
  expect(chat.last().text).toContain('✅ C’è già!');
  failing = false;
  await dune();
  expect(notices()).toHaveLength(1);
});

it('forgets after a month and stops at twenty a day for each person', () => {
  let now = Date.parse('2026-12-27T10:00:00Z');
  const sql = localDatabase();
  const seen = new SqlPresentNotices(sql, () => now);
  for (let id = 0; id < 20; id += 1) {
    expect(seen.allows(title(id))).toBe(true);
    seen.add(title(id));
  }
  expect(seen.allows(title(20))).toBe(false);
  expect(seen.allows({ user: 8, imdb: 'tt1' })).toBe(true);
  now += 25 * 60 * 60_000;
  expect(seen.allows(title(20))).toBe(true);
  expect(seen.allows(title(1))).toBe(false);
  expect(seen.allows({ ...title(1), season: 2 })).toBe(true);
  now += 30 * 24 * 60 * 60_000;
  expect(seen.allows(title(1))).toBe(true);
  seen.add(title(1));
  expect(sql.exec('SELECT * FROM present_notices').toArray()).toHaveLength(1);
});
