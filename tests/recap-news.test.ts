import { findNews, knownSince, newsTotal, type LibraryTitle } from '../src/domain/recap-news';
import { recapMessages } from '../src/domain/recap-text';
import { monthNumber, romeDate } from '../src/domain/rome-date';

const title = (id: number, values: Partial<LibraryTitle> = {}): LibraryTitle => ({
  keys: [`tt${id}`],
  kind: 'film',
  title: `Titolo ${id}`,
  year: 2020,
  addedAt: id,
  seasons: [],
  ...values,
});
const season = (number: number, addedAt = number) => ({ number, addedAt });
const words = { greeting: 'Ciao!', closing: 'Fine.' };
const december = { from: Date.parse('2026-12-01T17:00:00Z'), now: Date.parse('2027-01-01T17:00Z') };
const films = (count: number) =>
  findNews(
    Array.from({ length: count }, (_, index) => title(index + 1)),
    new Set()
  );

describe('what is new', () => {
  it('ignores a known title even when its date changes or it returns with another copy', () => {
    const known = new Set(knownSince([title(1)], 10));
    expect(newsTotal(findNews([title(1, { addedAt: 999 })], known))).toBe(0);
    const copy = title(1, { keys: ['tt1', 'plexid'], addedAt: 999 });
    expect(newsTotal(findNews([copy], known))).toBe(0);
  });

  it('counts copies in two libraries once and sorts from the oldest', () => {
    const news = findNews([title(5), title(2), title(5, { addedAt: 1 })], new Set());
    expect(news.film.map(({ title: name }) => name)).toEqual(['Titolo 5', 'Titolo 2']);
  });

  it('joins copies that share different identifiers', () => {
    const copies = [
      title(1, { keys: ['a'] }),
      title(1, { keys: ['b'] }),
      title(1, { keys: ['a', 'b'] }),
    ];
    expect(newsTotal(findNews(copies, new Set()))).toBe(1);
    const both = [title(1, { kind: 'anime' }), title(1)];
    expect(findNews(both, new Set()).anime).toHaveLength(1);
    expect(findNews(both.toReversed(), new Set()).anime).toHaveLength(1);
  });

  it('separates a new series from new seasons of a known one', () => {
    const known = new Set(
      knownSince([title(1, { kind: 'series', seasons: [season(1), season(4, 50)] })], 10)
    );
    const news = findNews(
      [
        title(1, { kind: 'series', seasons: [season(1), season(5, 40), season(4, 50)] }),
        title(2, { kind: 'series', seasons: [season(1), season(2)] }),
        title(3, { kind: 'anime' }),
      ],
      known
    );
    expect(news.seasons).toMatchObject([{ title: 'Titolo 1', seasons: [4, 5] }]);
    expect(news.series).toMatchObject([{ title: 'Titolo 2' }]);
    expect(news.anime).toHaveLength(1);
    expect(newsTotal(news)).toBe(4);
    const later = findNews(
      [title(2, { kind: 'series', seasons: [season(1), season(2), season(3)] })],
      new Set([...known, ...news.keys])
    );
    expect(later.seasons).toMatchObject([{ seasons: [3] }]);
  });
});

describe('the message', () => {
  it('fits a normal month in one caption under the cover of that month', () => {
    const news = findNews(
      [
        title(1),
        title(2, { kind: 'series' }),
        title(3, { kind: 'anime' }),
        title(9, { kind: 'series', seasons: [season(1), season(2), season(3)] }),
      ],
      new Set(['tt9', 'tt9:1'])
    );
    const messages = recapMessages(news, words, december);
    expect(messages).toHaveLength(1);
    expect(messages[0].cover).toBe(12);
    expect(messages[0].text).toBe(
      'Ciao!\nA dicembre sono arrivati 1 film, 1 serie TV, 1 titolo tra anime e cartoni e 2 nuove stagioni.\n\n🎬 FILM\n• Titolo 1 (2020)\n\n📺 SERIE TV\n• Titolo 2 (2020)\n\n🆕 NUOVE STAGIONI\n• Titolo 9, stagioni 2 e 3\n\n✨ ANIME E CARTONI\n• Titolo 3 (2020)\n\nFine.'
    );
    const bold = messages[0].entities.map(({ offset, length }) =>
      messages[0].text.slice(offset, offset + length)
    );
    expect(bold).toEqual([
      '1 film, 1 serie TV, 1 titolo tra anime e cartoni e 2 nuove stagioni',
      'FILM',
      'SERIE TV',
      'NUOVE STAGIONI',
      'ANIME E CARTONI',
    ]);
  });

  it.each([
    ['2026-12-10T12:00:00Z', 'Dal 10 dicembre 2026 a oggi è arrivato 1 film.'],
    ['2026-11-08T12:00:00Z', 'Dall’8 novembre 2026 a oggi è arrivato 1 film.'],
    ['2026-11-01T12:00:00Z', 'Dal 1º novembre 2026 a oggi è arrivato 1 film.'],
  ])('names the starting day when it is not a whole month, %s', (from, text) => {
    const [message] = recapMessages(films(1), words, { ...december, from: Date.parse(from) });
    expect(message.text).toContain(text);
    expect(message.cover).toBe(0);
  });

  it('keeps every title and never splits one, within the Telegram limits', () => {
    const news = findNews(
      Array.from({ length: 380 }, (_, index) =>
        title(index + 1, { title: `Un titolo piuttosto lungo\nnumero ${index + 1}` })
      ),
      new Set()
    );
    const [cover, ...list] = recapMessages(news, words, december);
    expect(cover.text.length).toBeLessThan(960);
    expect(list.length).toBeGreaterThan(1);
    const lines = list.flatMap(({ text }) => text.split('\n')).filter((row) => row.startsWith('•'));
    expect(lines).toHaveLength(380);
    lines.forEach((row, index) =>
      expect(row).toBe(`• Un titolo piuttosto lungo numero ${index + 1} (2020)`)
    );
    for (const { text, entities } of list) {
      expect(text.length).toBeLessThanOrEqual(4000);
      entities.forEach(({ offset, length }) =>
        expect(offset + length).toBeLessThanOrEqual(text.length)
      );
    }
    expect(list.at(-1)!.text.endsWith('Fine.')).toBe(true);
    expect(list.at(-1)!.cover).toBeUndefined();
  });

  it('folds only long lists', () => {
    expect(recapMessages(films(15), words, december)).toHaveLength(1);
    const [, list] = recapMessages(films(16), words, december);
    expect(list.entities.map(({ type }) => type)).toContain('expandable_blockquote');
  });
});

it('uses the Italian clock in winter and in summer', () => {
  expect(romeDate(Date.parse('2026-12-31T23:30:00Z'))).toEqual({
    year: 2027,
    month: 1,
    day: 1,
    hour: 0,
  });
  expect(romeDate(Date.parse('2026-07-01T16:00:00Z')).hour).toBe(18);
  expect(
    monthNumber({ year: 2027, month: 1, day: 1, hour: 0 }) -
      monthNumber({ year: 2026, month: 12, day: 1, hour: 0 })
  ).toBe(1);
});
