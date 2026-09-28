import {
  callbackData,
  handlerWith,
  IMDB,
  keyboardOf,
  labels,
  library,
  plexResult,
  plexWith,
  query,
  range,
  userMessage,
} from './support/present-series';
import { seriesCard } from '../src/bot/series-card-view';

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
      [{ text: '🔄 È uscito un nuovo episodio di S01', callback_data: `series-season:${IMDB}:1` }],
      [{ text: '🆕 Richiedi la S02', callback_data: `series-season:${IMDB}:2` }],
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
      `series-season:${IMDB}:3`,
      `series-season:${IMDB}:2`,
      `series-season:${IMDB}:4`,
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
