import type { RequestRecord, RequestStatus } from '../src/domain/request';
import { buildRequestHistoryPage } from '../src/domain/request-history';
import { formatRequestHistoryPage } from '../src/domain/request-history-format';
import { parseRequestHistoryAction, requestHistoryKeyboard } from '../src/bot/request-history-view';

const row = (
  imdbId: string,
  status: RequestStatus,
  timestamp: string,
  metadata: Partial<RequestRecord> = {}
): RequestRecord => ({
  id: `imdb.com/title/${imdbId}`,
  madeby: 'alice',
  users: '7',
  timestamp,
  status,
  ...metadata,
});

describe('request history filters and canonical ordering', () => {
  const rows = [
    row('tt0000001', '', '2026-07-17T12:00:00.000Z'),
    row('tt0000002', 'attesa', '2026-07-16T12:00:00.000Z'),
    row('tt0000003', 'completata', '2026-07-18T12:00:00.000Z'),
    row('tt0000004', 'declinata', '2026-07-19T12:00:00.000Z'),
  ];

  it('filters active and completed rows and calculates all counts', () => {
    const active = buildRequestHistoryPage(rows, 'active', 0);
    const completed = buildRequestHistoryPage(rows, 'completed', 0);

    expect(active.rows.map(({ id }) => id)).toEqual([
      'imdb.com/title/tt0000001',
      'imdb.com/title/tt0000002',
    ]);
    expect(completed.rows.map(({ id }) => id)).toEqual(['imdb.com/title/tt0000003']);
    expect(active.counts).toEqual({ active: 2, completed: 1, all: 4 });
  });

  it('puts open rows before closed rows in the all filter', () => {
    expect(buildRequestHistoryPage(rows, 'all', 0).rows.map(({ id }) => id)).toEqual([
      'imdb.com/title/tt0000001',
      'imdb.com/title/tt0000002',
      'imdb.com/title/tt0000004',
      'imdb.com/title/tt0000003',
    ]);
  });

  it('sorts valid timestamps newest first and invalid timestamps last', () => {
    const mixed = [
      row('tt0000011', '', 'not-an-iso-date'),
      row('tt0000012', '', '2026-07-14T12:00:00.000Z'),
      row('tt0000013', '', '2026-07-17T12:00:00.000Z'),
    ];
    expect(buildRequestHistoryPage(mixed, 'active', 0).rows.map(({ id }) => id)).toEqual([
      'imdb.com/title/tt0000013',
      'imdb.com/title/tt0000012',
      'imdb.com/title/tt0000011',
    ]);
  });
});

describe('request history pagination', () => {
  const rows = Array.from({ length: 11 }, (_, index) =>
    row(
      `tt${String(index + 1).padStart(7, '0')}`,
      '',
      `2026-07-${String(index + 1).padStart(2, '0')}T12:00:00.000Z`
    )
  );

  it('uses pages of five and exposes the first and last page', () => {
    const first = buildRequestHistoryPage(rows, 'active', 0);
    const last = buildRequestHistoryPage(rows, 'active', 2);

    expect(first).toMatchObject({ pageIndex: 0, pageCount: 3 });
    expect(first.rows).toHaveLength(5);
    expect(last).toMatchObject({ pageIndex: 2, pageCount: 3 });
    expect(last.rows).toHaveLength(1);
  });

  it('clamps a removed or invalid page to the current range', () => {
    expect(buildRequestHistoryPage(rows.slice(0, 2), 'active', 99).pageIndex).toBe(0);
    expect(buildRequestHistoryPage(rows, 'active', -1).pageIndex).toBe(0);
  });
});

describe('request history formatting and empty states', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-18T12:00:00.000Z'));
  });

  afterEach(() => jest.useRealTimers());

  it('shows status, localized title/year, Italian URL and relative age', () => {
    const page = buildRequestHistoryPage(
      [
        row('tt0133093', '', '2026-07-17T12:00:00.000Z', {
          title: 'Matrix',
          year: '1999',
        }),
      ],
      'active',
      0
    );

    expect(formatRequestHistoryPage(page)).toContain(
      '📨 Nuova · un giorno fa\nMatrix (1999)\nhttps://www.imdb.com/it/title/tt0133093/'
    );
  });

  it('shows the season scope next to the request status', () => {
    const page = buildRequestHistoryPage(
      [
        row('tt5753856', 'attesa', '2026-07-17T12:00:00.000Z', {
          title: 'Dark',
          year: '2017',
          season: 3,
        }),
      ],
      'active',
      0
    );

    expect(formatRequestHistoryPage(page)).toContain('In attesa · S03');
    expect(formatRequestHistoryPage(page)).toContain('Dark (2017)');
  });

  it('keeps a legacy row clean and truncates defensive long titles', () => {
    const page = buildRequestHistoryPage(
      [row('tt0133093', '', 'not-a-date', { title: 'x'.repeat(5_000), year: '1999' })],
      'active',
      0
    );
    const text = formatRequestHistoryPage(page);

    expect(text.length).toBeLessThanOrEqual(4_096);
    expect(text).toContain('…');
    expect(text).toContain('https://www.imdb.com/it/title/tt0133093/');
  });

  it('distinguishes no requests from an empty selected filter', () => {
    expect(formatRequestHistoryPage(buildRequestHistoryPage([], 'active', 0))).toContain(
      'Non hai ancora nessuna richiesta'
    );
    expect(
      formatRequestHistoryPage(
        buildRequestHistoryPage(
          [row('tt0133093', 'completata', '2026-07-17T12:00:00.000Z')],
          'active',
          0
        )
      )
    ).toContain('Non ci sono richieste attive');
    expect(
      formatRequestHistoryPage(
        buildRequestHistoryPage([row('tt0133093', '', '2026-07-17T12:00:00.000Z')], 'completed', 0)
      )
    ).toContain('Non ci sono ancora richieste completate');
  });
});

describe('request history keyboard', () => {
  it('shows counts, available arrows, refresh/new actions and short callbacks', () => {
    const page = buildRequestHistoryPage(
      Array.from({ length: 6 }, (_, index) =>
        row(`tt${String(index + 1).padStart(7, '0')}`, '', '2026-07-18T12:00:00.000Z')
      ),
      'active',
      0
    );
    const keyboard = requestHistoryKeyboard(page);
    const buttons = keyboard.inline_keyboard.flat();

    expect(buttons.map(({ text }) => text).join(' ')).toContain('Attive (6)');
    expect(buttons.map(({ text }) => text)).toContain('▶️');
    expect(buttons.map(({ text }) => text)).toContain('🔄 Aggiorna');
    expect(buttons.map(({ text }) => text)).toContain('➕ Nuova richiesta');
    for (const button of buttons) {
      if ('callback_data' in button) {
        expect(Buffer.byteLength(button.callback_data)).toBeLessThanOrEqual(64);
      }
    }
  });

  it('parses only valid stateless history callbacks', () => {
    expect(parseRequestHistoryAction('requests:completed:2')).toEqual({
      type: 'page',
      filter: 'completed',
      pageIndex: 2,
    });
    expect(parseRequestHistoryAction('requests:new')).toEqual({ type: 'new' });
    expect(parseRequestHistoryAction('requests:unknown:0')).toBeUndefined();
  });
});
