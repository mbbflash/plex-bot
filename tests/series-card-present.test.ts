import {
  callbackData,
  selectSeason,
  handlerWith,
  IMDB,
  keyboardOf,
  labels,
  library,
  logMessage,
  plexResult,
  plexWith,
  query,
  range,
  userMessage,
} from './support/present-series';
import { seasonCard, seriesCard } from '../src/bot/series-card-view';

describe('series card', () => {
  it('shows Lanterns with its state in the text and only actions as buttons', async () => {
    const { handler, methods } = handlerWith(plexWith(library('1', { 1: range(1, 7) })));

    await handler(query(`sc:${IMDB}`));

    expect(methods.editMessageReplyMarkup).toHaveBeenCalledWith(10, 10, {
      reply_markup: { inline_keyboard: [] },
    });
    const card = userMessage(methods, 'già su Plex');
    expect(card?.[1]).toBe(
      `📺 Questa serie è già su Plex:\n   S01 · E01–E07\n\nhttps://www.imdb.com/it/title/${IMDB}/\n\nCosa ti serve?`
    );
    expect(keyboardOf(card?.[2])).toEqual([
      [
        {
          text: '🔄 È uscito un nuovo episodio di S01',
          callback_data: expect.stringMatching(/^sr:/),
        },
      ],
      [{ text: '🆕 Richiedi la S02', callback_data: expect.stringMatching(/^sr:/) }],
      [{ text: '✏️ Altra stagione', callback_data: `season:start:${IMDB}` }],
      [{ text: '🔎 Fai una nuova richiesta', callback_data: 'start:new' }],
    ]);
  });

  it('describes every season state and proposes one action per problem', async () => {
    const { handler, methods } = handlerWith(
      plexWith(library('1', { 1: range(1, 10), 3: [1, 2, 3, 5, 6, 7, 8, 9] }))
    );

    await handler(query(`sc:${IMDB}`));

    const card = userMessage(methods, 'già su Plex');
    expect(card?.[1]).toContain(
      '   S01 · E01–E10\n   S02 · non presente\n   S03 · fino a E09, manca E04\n'
    );
    expect(labels(card?.[2])).toEqual([
      '⚠️ Mancano episodi di S03',
      '📥 Richiedi la S02',
      '🆕 Richiedi la S04',
      '✏️ Altra stagione',
      '🔎 Fai una nuova richiesta',
    ]);
    expect(callbackData(card?.[2]).slice(0, 3)).toEqual([
      expect.stringMatching(/^sr:/),
      expect.stringMatching(/^sr:/),
      expect.stringMatching(/^sr:/),
    ]);
  });

  it('flags holes in an earlier season after the latest-season shortcut', () => {
    const card = seriesCard(IMDB, {
      status: 'present',
      entries: [library('1', { 1: [1, 2, 3, 5, 6, 7, 8], 2: range(1, 6) })],
    });
    expect(labels({ reply_markup: card.replyMarkup })).toEqual([
      '🔄 È uscito un nuovo episodio di S02',
      '⚠️ Mancano episodi di S01',
      '🆕 Richiedi la S03',
      '✏️ Altra stagione',
      '🔎 Fai una nuova richiesta',
    ]);
  });
});

describe('series card edge cases', () => {
  it('merges libraries and offers only S01 for a specials-only series', () => {
    const merged = seriesCard(IMDB, {
      status: 'present',
      entries: [library('1', { 3: range(1, 5) }), library('2', { 3: range(6, 8) })],
    });
    expect(merged.text).toContain('S03 · E01–E08');

    const specials = seriesCard(IMDB, { status: 'present', entries: [library('1', { 0: [1] })] });
    expect(specials.text).toContain('soltanto speciali');
    expect(labels({ reply_markup: specials.replyMarkup })).toEqual([
      '🆕 Richiedi la S01',
      '✏️ Altra stagione',
      '🔎 Fai una nuova richiesta',
    ]);
  });

  it('summarizes older seasons of a long series', () => {
    const seasons = Object.fromEntries(range(1, 35).map((season) => [season, range(1, 10)]));
    const card = seriesCard(IMDB, { status: 'present', entries: [library('1', seasons)] });
    expect(card.text).toContain('   S25 · E01–E10\n');
    expect(card.text).not.toContain('S24 ·');
    expect(card.text).toContain('   S35 · E01–E10\n   …e altre 24 stagioni');
    expect(labels({ reply_markup: card.replyMarkup })).toEqual([
      '🔄 È uscito un nuovo episodio di S35',
      '🆕 Richiedi la S36',
      '✏️ Altra stagione',
      '🔎 Fai una nuova richiesta',
    ]);
  });

  it.each([
    ['absent', { status: 'absent' } as const, '📭 Questa serie non è ancora su Plex.'],
    [
      'unknown',
      { status: 'unknown', reason: 'timeout' } as const,
      "🟠 In questo momento non riesco a verificare cosa c'è su Plex",
    ],
  ])('offers the whole series or a single season when Plex is %s', async (_label, result, text) => {
    const { handler, methods, store } = handlerWith(plexResult(result));

    await handler(query(`sc:${IMDB}`));

    const card = userMessage(methods, IMDB);
    expect(card?.[1]).toContain(text);
    expect(callbackData(card?.[2])).toEqual([`series:${IMDB}`, `sc:${IMDB}:pick`]);
    expect(store.saveRequest).not.toHaveBeenCalled();
  });
});

/** Libreria con gli episodi da E01 all'ultimo, datando l'ultimo episodio di ogni stagione. */
const dated = (seasons: Record<number, { latest: number; addedAt?: Date }>) => {
  const entry = library(
    '1',
    Object.fromEntries(
      Object.entries(seasons).map(([season, { latest }]) => [season, range(1, latest)])
    )
  );
  const progress = entry.details.seasonProgress.map((item) => ({
    ...item,
    latestEpisode: item.latestEpisode && {
      ...item.latestEpisode,
      addedAt: seasons[item.season].addedAt,
    },
  }));
  const [season, value] = Object.entries(seasons).at(-1)!;
  return {
    ...entry,
    details: {
      ...entry.details,
      seasonProgress: progress,
      latestEpisode: { season: Number(season), episode: value.latest, addedAt: value.addedAt },
    },
  };
};

describe('latest upload dates', () => {
  const NOW = new Date('2026-09-29T12:00:00Z');
  const sep12 = new Date('2026-09-12T07:00:00Z');
  const sep28 = new Date('2026-09-28T05:30:00Z');

  beforeEach(() => {
    jest.useFakeTimers({
      now: NOW,
      doNotFake: [
        'nextTick',
        'setImmediate',
        'clearImmediate',
        'queueMicrotask',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
      ],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the latest uploaded episode below the season lines', () => {
    const card = seriesCard(IMDB, {
      status: 'present',
      entries: [dated({ 1: { latest: 10, addedAt: sep28 }, 2: { latest: 7, addedAt: sep12 } })],
    });
    expect(card.text).toBe(
      '📺 Questa serie è già su Plex:\n   S01 · E01–E10\n   S02 · E01–E07\n\n' +
        '🕒 Ultimo episodio caricato: S02E07, il 12 settembre 2026 (17 giorni fa)\n\n' +
        `https://www.imdb.com/it/title/${IMDB}/\n\nCosa ti serve?`
    );
  });

  it('omits the line without a date', () => {
    const card = seriesCard(IMDB, { status: 'present', entries: [dated({ 1: { latest: 7 } })] });
    expect(card.text).not.toContain('🕒');
  });

  it('dates the latest episode of a season with its time in the first week', () => {
    const result = {
      status: 'present' as const,
      entries: [dated({ 2: { latest: 7, addedAt: sep28 } })],
    };
    expect(seasonCard(IMDB, 2, result).text).toContain(
      'S02 su Plex: episodi da E01 a E07, nessuno mancante.\n' +
        'E07 caricato il 28 settembre 2026 alle 07:30 (1 giorno e 6 ore fa).\n' +
        'È uscito un nuovo episodio?'
    );
  });

  it('dates the latest episode of a season with missing episodes', () => {
    const entry = dated({ 3: { latest: 9, addedAt: sep12 } });
    entry.details.seasonProgress[0].episodes = [1, 2, 3, 5, 6, 7, 8, 9];
    expect(seasonCard(IMDB, 3, { status: 'present', entries: [entry] }).text).toContain(
      'ma manca: E04.\nE09 caricato il 12 settembre 2026 (17 giorni fa).'
    );
  });

  it('tells the admin how old the latest episode is', async () => {
    const { handler, methods } = handlerWith(plexWith(dated({ 1: { latest: 7, addedAt: sep28 } })));

    await handler(await selectSeason(handler, methods, 1));

    expect(logMessage(methods)).toContain(
      'Tipo: 🔄 nuovi episodi dopo E07 (caricato 1 giorno e 6 ore fa)'
    );
  });
});
