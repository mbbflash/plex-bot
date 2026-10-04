import type { CallbackQuery } from 'grammy/types';
import { seasonCard, seasonPicker, seriesCard } from '../src/bot/series-card-view';
import type { AvailabilityResult } from '../src/domain/plex-availability';
import {
  callbackData,
  handlerWith,
  IMDB,
  keyboardOf,
  labels,
  library,
  LOG_CHANNEL,
  logMessage,
  plexResult,
  plexWith,
  query,
  range,
  userMessage,
} from './support/present-series';

describe('navigation within the same message', () => {
  it('shows the neutral season picker without querying Plex', async () => {
    const plex = plexResult({ status: 'absent' });
    const { handler, methods } = handlerWith(plex);

    await handler(query(`sc:${IMDB}:pick`));

    expect(plex.find).not.toHaveBeenCalled();
    const [chatId, messageId, text, options] = methods.editMessageText.mock.calls[0];
    expect([chatId, messageId]).toEqual([10, 10]);
    expect(text).toContain('Quale stagione vuoi richiedere?');
    expect(labels(options)).toEqual([
      ...range(1, 8).map((season) => `S0${season}`),
      '✏️ Altra stagione',
      '⬅️ Indietro',
    ]);
    expect(methods.sendMessage).not.toHaveBeenCalled();
  });

  it('navigates the neutral grid of an absent series and goes back', async () => {
    const { handler, methods } = handlerWith(plexResult({ status: 'absent' }));

    await handler(query(`sc:${IMDB}:pick`));
    await handler(query(`ss:${IMDB}:3`));
    await handler(query(`sc:${IMDB}:back`));

    const texts = methods.editMessageText.mock.calls.map((call) => call[2]);
    expect(texts[0]).toContain('Quale stagione vuoi richiedere?');
    expect(texts[1]).toContain('S03 non è ancora su Plex.');
    expect(texts[2]).toContain('📭 Questa serie non è ancora su Plex.');
    expect(methods.sendMessage).not.toHaveBeenCalled();
  });

  it('keeps legacy grid buttons working with missing episodes and back', async () => {
    const { handler, methods } = handlerWith(
      plexWith(library('1', { 3: [1, 2, 3, 5, 6, 7, 8, 9] }))
    );

    await handler(query(`ss:${IMDB}:3`));
    await handler(query(`sc:${IMDB}:back`));

    const [season, back] = methods.editMessageText.mock.calls;
    expect(season[2]).toBe(
      `📺 S03 su Plex arriva fino a E09, ma manca: E04.\n\nhttps://www.imdb.com/it/title/${IMDB}/`
    );
    expect(keyboardOf(season[3])).toEqual([
      [
        {
          text: '✅ Richiedi gli episodi mancanti di S03',
          callback_data: `series-season:${IMDB}:3`,
        },
      ],
      [{ text: '⬅️ Indietro', callback_data: `sc:${IMDB}:back` }],
    ]);
    expect(back[2]).toContain('già su Plex');
    expect(methods.sendMessage).not.toHaveBeenCalled();
  });
});

describe('season card', () => {
  it('describes new episodes, absent seasons, missing numbering and unknown coverage', () => {
    const result: AvailabilityResult = {
      status: 'present',
      entries: [library('1', { 1: range(1, 7), 2: [] })],
    };
    expect(seasonCard(IMDB, 1, result).text).toContain(
      'S01 su Plex: episodi da E01 a E07, nessuno mancante.\nÈ uscito un nuovo episodio?'
    );
    expect(labels({ reply_markup: seasonCard(IMDB, 1, result).replyMarkup })[0]).toBe(
      '✅ Sì, richiedi i nuovi episodi di S01'
    );
    expect(seasonCard(IMDB, 4, result).text).toContain('S04 non è ancora su Plex.');
    expect(seasonCard(IMDB, 2, result).text).toContain('non riesco a leggere la numerazione');
    const unknown = seasonCard(IMDB, 3, { status: 'unknown', reason: 'timeout' });
    expect(unknown.text).toContain('Non riesco a verificare S03');
    expect(unknown.text).not.toContain('non è ancora su Plex');
    expect(labels({ reply_markup: unknown.replyMarkup })[0]).toBe('✅ Richiedi S03');
  });

  it('falls back to a new message when the edit fails', async () => {
    const { handler, methods } = handlerWith(plexWith(library('1', { 1: range(1, 7) })));
    methods.editMessageText.mockRejectedValueOnce(new Error('message to edit not found'));

    await handler(query(`ss:${IMDB}:1`));

    expect(userMessage(methods, 'nessuno mancante')).toBeDefined();
  });

  it('ignores an edit that would not change the message', async () => {
    const { handler, methods } = handlerWith(plexWith(library('1', { 1: range(1, 7) })));
    methods.editMessageText.mockRejectedValueOnce(
      new Error('Bad Request: message is not modified')
    );

    await handler(query(`sc:${IMDB}:back`));

    expect(methods.sendMessage).not.toHaveBeenCalled();
  });
});

describe('season submissions', () => {
  it('forwards the latest Lanterns episode with a single tap on the shortcut', async () => {
    const plex = plexWith(library('1', { 1: range(1, 7) }));
    const { handler, methods, store } = handlerWith(plex);

    await handler(query(`series-season:${IMDB}:1`));

    expect(plex.find).toHaveBeenCalledWith(IMDB, 'series', { skipRecent: true });
    expect(store.saveRequest).toHaveBeenCalledWith(expect.objectContaining({ season: 1 }));
    expect(userMessage(methods, 'La tua richiesta per S01 è stata inoltrata')).toBeDefined();
    expect(logMessage(methods)).toContain('Stagione: S01\nTipo: 🔄 nuovi episodi dopo E07');
  });

  it.each([
    [{ 3: [1, 2, 3, 5, 6] }, 3, 'Tipo: ⚠️ episodi mancanti: E04'],
    [{ 1: range(1, 7) }, 2, 'Tipo: 🆕 stagione non presente'],
  ])('describes the request kind for the admin', async (seasons, season, kind) => {
    const { handler, methods } = handlerWith(plexWith(library('1', seasons)));

    await handler(query(`series-season:${IMDB}:${season}`));

    expect(logMessage(methods)).toContain(kind);
  });

  it.each([
    ['📥 Richiedi la S02', { 1: range(1, 5), 3: range(1, 4) }, 2, 'Tipo: 🆕 stagione non presente'],
    ['🆕 Richiedi la S04', { 3: range(1, 4) }, 4, 'Tipo: 🆕 stagione non presente'],
    [
      '⚠️ Mancano episodi di S01',
      { 1: [1, 3], 2: range(1, 4) },
      1,
      'Tipo: ⚠️ episodi mancanti: E02',
    ],
  ])('forwards "%s" with a single tap', async (label, seasons, season, kind) => {
    const plex = plexWith(library('1', seasons));
    const { handler, methods, store } = handlerWith(plex);

    await handler(query(`sc:${IMDB}`));
    const card = userMessage(methods, 'già su Plex');
    const action = keyboardOf(card?.[2])
      .flat()
      .find((button) => button.text === label);
    expect(action?.callback_data).toBe(`series-season:${IMDB}:${season}`);

    await handler(query(action?.callback_data ?? ''));

    expect(store.saveRequest).toHaveBeenCalledWith(expect.objectContaining({ season }));
    expect(logMessage(methods)).toContain(kind);
  });
});

describe('whole-title submissions and joins', () => {
  it('labels missing legacy context instead of deriving a new kind when a user joins', async () => {
    const { handler, methods, store } = handlerWith(plexWith(library('1', { 1: range(1, 8) })));
    store.getRow.mockResolvedValue({
      id: `imdb.com/title/${IMDB}`,
      season: 1,
      madeby: 'bob',
      users: '8',
      timestamp: '2026-09-01T10:00:00.000Z',
      chat_id: LOG_CHANNEL,
      msg_id: '99',
    });

    await handler(query(`series-season:${IMDB}:1`));

    expect(methods.editMessageText).toHaveBeenCalledWith(
      LOG_CHANNEL,
      99,
      expect.stringContaining('Tipo: Richiesta stagionale legacy'),
      expect.any(Object)
    );
  });

  it('returns to the series card instead of refusing a present whole series', async () => {
    const { handler, methods, store } = handlerWith(plexWith(library('1', { 1: range(1, 7) })));

    await handler(query(`series:${IMDB}`));

    expect(userMessage(methods, 'già su Plex')).toBeDefined();
    expect(userMessage(methods, 'non è stata inoltrata')).toBeUndefined();
    expect(store.saveRequest).not.toHaveBeenCalled();
    expect(logMessage(methods)).toBeUndefined();
  });

  it('keeps logging an already satisfied movie', async () => {
    const plex = plexResult({
      status: 'present',
      entries: [{ libraryId: 'm', libraryTitle: 'Film', details: { kind: 'movie' } }],
    });
    const { handler, methods, store } = handlerWith(plex);

    await handler(query('movie:tt7654321'));

    expect(logMessage(methods)).toContain('Già soddisfatta');
    expect(store.saveRequest).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completata' })
    );
    expect(callbackData(userMessage(methods, 'non è stata inoltrata')?.[2])).toEqual(['start:new']);
  });
});

describe('legacy buttons', () => {
  it('ignores the log reference when confirming a season', async () => {
    const { handler, methods, store } = handlerWith(plexWith(library('1', { 3: range(1, 8) })));

    await handler(query(`series-season:${IMDB}:3:4321`));

    expect(store.saveRequest).toHaveBeenCalledWith(expect.objectContaining({ season: 3 }));
    expect(methods.deleteMessage).not.toHaveBeenCalled();
    expect(methods.editMessageText).not.toHaveBeenCalledWith(
      10,
      10,
      expect.anything(),
      expect.anything()
    );
  });

  it('routes old shortcuts to the season card', async () => {
    const { handler, methods } = handlerWith(plexWith(library('1', { 1: range(1, 5) })));

    await handler(query(`season:update:${IMDB}:1:4321`));

    expect(methods.editMessageReplyMarkup).toHaveBeenCalledWith(10, 10, {
      reply_markup: { inline_keyboard: [] },
    });
    expect(userMessage(methods, 'episodi da E01 a E05')).toBeDefined();
  });

  it('opens the free-text prompt without a log reference', async () => {
    const { handler, methods } = handlerWith(plexWith(library('1', { 1: range(1, 5) })));

    await handler(query(`season:start:${IMDB}:4321`));

    const prompt = userMessage(methods, 'Quale stagione vuoi richiedere per');
    expect(prompt?.[1]).not.toContain('Rif.');
    expect(prompt?.[2]).toEqual({ reply_markup: { force_reply: true } });
  });

  it('does not answer an unknown callback', async () => {
    const { handler, methods } = handlerWith(plexWith());

    await handler({ ...query('sc:not-an-id'), data: 'sc:not-an-id' } as CallbackQuery);

    expect(methods.sendMessage).not.toHaveBeenCalled();
  });
});

it('keeps every generated callback within the 64-byte Telegram limit', () => {
  const imdbId = 'tt1234567890';
  const seasons = Object.fromEntries(range(9990, 9999).map((season) => [season, [1, 3]]));
  const result: AvailabilityResult = { status: 'present', entries: [library('1', seasons)] };
  const views = [
    seriesCard(imdbId, result),
    seriesCard(imdbId, { status: 'absent' }),
    seasonPicker(imdbId),
    seasonCard(imdbId, 9999, result),
  ];
  const data = views.flatMap((view) => callbackData({ reply_markup: view.replyMarkup }));
  expect(data.length).toBeGreaterThan(10);
  for (const value of data) {
    expect(Buffer.byteLength(value)).toBeLessThanOrEqual(64);
  }
});
