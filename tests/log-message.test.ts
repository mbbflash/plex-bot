import { formatLogMessage, requestKeyFromLog } from '../src/bot/log-message';

const seasonRequest = {
  id: 'imdb.com/title/tt0903747',
  season: 3,
  madeby: 'alice',
  status: '' as const,
};

it('formats every log line in the canonical order', () => {
  expect(
    formatLogMessage(seasonRequest, { users: 2, kind: '🆕 stagione non presente', coverage: 'X' })
  ).toBe(
    [
      'Creatore: @alice',
      'Richiede: https://www.imdb.com/it/title/tt0903747/',
      'Stagione: S03',
      'Tipo: 🆕 stagione non presente',
      'Copertura Plex:\nX',
      'Utenti in attesa: 2',
      'Stato: 📨 Nuova',
    ].join('\n')
  );
});

it('omits optional lines for a whole-title request', () => {
  expect(
    formatLogMessage({ ...seasonRequest, season: undefined, status: 'attesa' }, { users: 1 })
  ).toBe(
    'Creatore: @alice\nRichiede: https://www.imdb.com/it/title/tt0903747/\nUtenti in attesa: 1\nStato: ⏸ In attesa'
  );
});

it('reads back the same request key it writes', () => {
  expect(requestKeyFromLog(formatLogMessage(seasonRequest, { users: 1 }))).toEqual({
    id: 'imdb.com/title/tt0903747',
    season: 3,
  });
  expect(
    requestKeyFromLog(formatLogMessage({ ...seasonRequest, season: undefined }, { users: 1 }))
  ).toEqual({ id: 'imdb.com/title/tt0903747' });
  expect(requestKeyFromLog('nessun link')).toBeUndefined();
});
