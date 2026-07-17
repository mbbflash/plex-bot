import { buildRequestRecord, isClosed, requesterIds, statusLabel } from '../src/domain/request';

const timeFormat = 'DD MMMM YYYY @ HH:mm';

/**
 * buildRequestRecord
 */

it('builds a persistence record from a validated Telegram callback', () => {
  const d = {
    from: { id: 100000001, username: 'utente_prova' },
    message: { date: 1593612465 },
    data: 'tt6751668',
  };
  expect(buildRequestRecord(d, '-1000000000001', timeFormat)).toEqual({
    chat_id: '-1000000000001',
    id: 'imdb.com/title/tt6751668',
    madeby: 'utente_prova',
    timestamp: '01 July 2020 @ 16:07',
    users: '100000001',
  });
});

it('fails when required Telegram callback data is absent', () => {
  const d = {
    from: { id: 100000001, username: 'utente_prova' },
    data: 'tt6751668',
  };
  expect(() => {
    // @ts-expect-error buildRequestRecord requires a validated callback argument
    buildRequestRecord();
  }).toThrow(TypeError);

  expect(() => {
    // @ts-expect-error the validated source must include the message timestamp
    buildRequestRecord(d, '-1000000000001', timeFormat);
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

it('parses requester ids from the legacy ampersand-separated column', () => {
  expect(requesterIds('7&8&9')).toEqual(['7', '8', '9']);
  expect(requesterIds('')).toEqual([]);
});
