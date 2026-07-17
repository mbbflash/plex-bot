import {
  formatRequestAge,
  formatRequestList,
  rowBuilder,
  statusLabel,
  isClosed,
} from '../src/domain/request';

/**
 * rowBuilder
 */

it('should build a row', () => {
  const d = {
    from: { id: 100000001, username: 'utente_prova' },
    message: { date: 1593612465 },
    data: 'tt6751668',
  };
  expect(rowBuilder(d, '-1000000000001')).toEqual({
    chat_id: '-1000000000001',
    id: 'imdb.com/title/tt6751668',
    madeby: 'utente_prova',
    timestamp: '2020-07-01T14:07:45.000Z',
    users: '100000001',
  });
});

it('should throw an error', () => {
  const d = {
    from: { id: 100000001, username: 'utente_prova' },
    data: 'tt6751668',
  };
  expect(() => {
    // @ts-expect-error rowBuilder requires a query argument
    rowBuilder();
  }).toThrow(TypeError);

  expect(() => {
    rowBuilder(d, '-1000000000001');
  }).toThrow(TypeError);
});

/**
 * statusLabel
 */

it('maps each status to its label', () => {
  expect(statusLabel('')).toBe('📨 Nuova');
  expect(statusLabel(undefined)).toBe('📨 Nuova');
  expect(statusLabel('attesa')).toBe('⏸ In attesa');
  expect(statusLabel('completata')).toBe('✅ Completata');
  expect(statusLabel('declinata')).toBe('❌ Declinata');
});

it('falls back to the new label for unknown statuses', () => {
  expect(statusLabel('boh')).toBe('📨 Nuova');
});

/**
 * isClosed
 */

it('treats only completata/declinata as closed', () => {
  expect(isClosed({ status: 'completata' })).toBe(true);
  expect(isClosed({ status: 'declinata' })).toBe(true);
  expect(isClosed({ status: 'attesa' })).toBe(false);
  expect(isClosed({ status: '' })).toBe(false);
  expect(isClosed({ status: undefined })).toBe(false);
});

describe('request date formatting', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-18T12:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('formats relative ages in Italian and never exposes Invalid date', () => {
    expect(formatRequestAge('2026-07-15T12:00:00.000Z')).toBe('3 giorni fa');
    expect(formatRequestAge('not-an-iso-date')).toBe('data non disponibile');
  });

  it('sorts valid ISO timestamps newest first and invalid timestamps last', () => {
    const rows = [
      {
        id: 'invalid',
        madeby: 'alice',
        users: '7',
        timestamp: 'not-an-iso-date',
        status: '' as const,
      },
      {
        id: 'older',
        madeby: 'alice',
        users: '7',
        timestamp: '2026-07-14T12:00:00.000Z',
        status: '' as const,
      },
      {
        id: 'newer',
        madeby: 'alice',
        users: '7',
        timestamp: '2026-07-17T12:00:00.000Z',
        status: '' as const,
      },
    ];

    const result = formatRequestList(rows);

    expect(result.indexOf('newer')).toBeLessThan(result.indexOf('older'));
    expect(result.indexOf('older')).toBeLessThan(result.indexOf('invalid'));
    expect(result).toContain('data non disponibile');
  });
});
