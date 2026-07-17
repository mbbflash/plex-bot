import { rowBuilder, statusLabel, isClosed } from '../src/domain/request';

const timeFormat = 'DD MMMM YYYY @ HH:mm';

/**
 * rowBuilder
 */

it('should build a row', () => {
  const d = {
    from: { id: 100000001, username: 'utente_prova' },
    message: { date: 1593612465 },
    data: 'tt6751668',
  };
  expect(rowBuilder(d, '-1000000000001', timeFormat)).toEqual({
    chat_id: '-1000000000001',
    id: 'imdb.com/title/tt6751668',
    madeby: 'utente_prova',
    timestamp: '01 July 2020 @ 16:07',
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
    rowBuilder(d, '-1000000000001', timeFormat);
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
