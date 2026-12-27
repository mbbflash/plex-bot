import { prepareWorksheets, SheetReport } from '../src/infrastructure/sheet-report';
import type { PeriodStats, ViewingSummary } from '../src/domain/viewing-stats';
import type { ContentIssue } from '../src/domain/tv-state';
import { memoryDatabase } from './support/memory-database';
import { reportSheets } from './support/report-sheets';

const NOW = Date.parse('2026-12-27T08:30:00Z');
const film = {
  request_id: 'a',
  id: 'imdb.com/title/tt0000001',
  madeby: 'giulia',
  users: '7&8',
  timestamp: '2026-12-26T20:40:00.000Z',
  title: '=IMPORTXML("x")',
  year: '2024',
  content_type: 'movie',
};
const series = {
  request_id: 'b',
  id: 'imdb.com/title/tt0000002',
  season: '3',
  madeby: 'vecchio',
  users: '',
  timestamp: '2026-07-01T10:00:00.000Z',
  status: 'completata',
  title: 'Una serie',
};
const user = (user_id: string, name: string, username = '') => ({
  user_id,
  name,
  username,
  status: 'approved',
  requested_at: '2026-12-01T10:00:00.000Z',
});
const issue: ContentIssue = {
  id: 'i',
  kind: 'issue',
  imdb: 'tt0000002',
  season: 2,
  episodes: [1, 2, 3],
  reason: 'subtitles',
  note: 'Dal secondo episodio',
  users: [{ user: '8', chat: 8 }],
  status: 'active',
  events: [],
  actions: [],
  title: 'Una serie',
};

let output: jest.SpyInstance;
beforeEach(() => {
  output = jest.spyOn(console, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

const filled = async () => {
  const { database } = memoryDatabase();
  await database.table('requests').addRows([film, series]);
  await database.table('bot_users').addRows([user('7', 'Giulia', 'giulia'), user('8', '')]);
  await database.table('content_issues').addRow({ id: 'i', payload: JSON.stringify(issue) });
  return database;
};
const reportOf = (
  database: Awaited<ReturnType<typeof filled>>,
  sheets: ReturnType<typeof reportSheets>,
  viewing?: ViewingSummary
) =>
  new SheetReport(
    database,
    () => sheets.google,
    () => viewing,
    () => NOW
  );

it('writes readable rows, newest first, as plain text and without Telegram IDs', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  const sheets = reportSheets();
  expect(await reportOf(await filled(), sheets).copyAll()).toBe(true);
  expect(sheets.data.Richieste).toEqual([
    [
      'Una serie',
      '',
      'Serie',
      '3',
      'vecchio',
      '01/07/2026 12:00',
      '✅ Completata',
      'https://www.imdb.com/it/title/tt0000002/',
    ],
    [
      '=IMPORTXML("x")',
      '2024',
      'Film',
      '',
      'Giulia, Senza nome',
      '26/12/2026 21:40',
      '📨 Nuova',
      'https://www.imdb.com/it/title/tt0000001/',
    ],
  ]);
  expect(sheets.data.Utenti).toEqual([
    ['Giulia', '@giulia', '✅ Abilitato', '1', '01/12/2026 11:00', ''],
    ['Senza nome', '', '✅ Abilitato', '1', '01/12/2026 11:00', ''],
  ]);
  expect(sheets.data.Problemi).toEqual([
    [
      'Una serie',
      '2',
      'episodi 1-3',
      'Mancano i sottotitoli',
      'Dal secondo episodio',
      'Senza nome',
      '27/12/2026 09:30',
      '📨 Da sistemare',
    ],
  ]);
  expect(sheets.data.Statistiche).toEqual([
    ['Richieste ricevute', '1', '1', '2'],
    ['Di queste, completate', '0', '0', '1'],
  ]);
  const added = sheets.writes.mock.calls.filter(([action]) => action === 'add');
  expect(added).toHaveLength(4);
  expect(added.every(([, , options]) => options.raw)).toBe(true);
});

it('shows only totals and titles of what people watch', async () => {
  const period: PeriodStats = {
    minutes: 150,
    films: 1,
    episodes: 2,
    people: [{ name: 'Nome privato', minutes: 150, films: 1, episodes: 2 }],
    topFilms: [{ title: 'Un film', people: 1 }],
    topShows: [],
  };
  const viewing = { readAt: NOW, periods: { w: period, m: period, y: period } } as ViewingSummary;
  const sheets = reportSheets();
  await reportOf(await filled(), sheets, viewing).copyAll();
  expect(sheets.data.Statistiche).toContainEqual(['Ore guardate, stima', '3', '3', '3']);
  const best = 'Un film · 1 persona';
  expect(sheets.data.Statistiche).toContainEqual(['Film più visti, 1º', best, best, best]);
  expect(JSON.stringify(sheets.data)).not.toContain('Nome privato');
});

it('calls Google only for changes the report shows, and repairs manual edits', async () => {
  const database = await filled();
  const sheets = reportSheets();
  const report = reportOf(database, sheets);
  await report.copyChanges();
  await report.copyChanges();
  await database.table('bot_panels').addRow({ key: 'recovery' });
  await report.copyChanges();
  expect(sheets.loadInfo).toHaveBeenCalledTimes(1);

  sheets.writes.mockClear();
  await report.copyAll();
  expect(sheets.writes).not.toHaveBeenCalled();
  sheets.data.Utenti[0][0] = 'a mano';
  await report.copyAll();
  expect(sheets.data.Utenti[0][0]).toBe('Giulia');
  expect(sheets.writes).toHaveBeenCalledTimes(2);
});

it('never fails the bot when Google is down, waits, then catches up', async () => {
  let now = NOW;
  const database = await filled();
  const sheets = reportSheets();
  const report = new SheetReport(
    database,
    () => sheets.google,
    undefined,
    () => now
  );
  sheets.loadInfo.mockRejectedValueOnce(new Error('contains request data'));
  await report.copyChanges();
  await report.copyChanges();
  expect(sheets.loadInfo).toHaveBeenCalledTimes(1);
  const logs = output.mock.calls.join('');
  expect(logs).toContain('ReportError');
  expect(logs).not.toContain('contains request data');

  now += 5 * 60_000;
  await report.copyChanges();
  expect(sheets.data.Richieste).toHaveLength(2);
});

it('never clears a worksheet with other columns', async () => {
  const sheets = reportSheets({ Richieste: [['dati di altri']] });
  Object.assign(sheets.google.sheetsByTitle.Richieste, { headerValues: ['id', 'season'] });
  expect(await reportOf(await filled(), sheets).copyAll()).toBe(false);
  expect(sheets.writes).not.toHaveBeenCalled();
});

it('creates only the missing worksheets', async () => {
  const { google } = reportSheets();
  const cell = {};
  const sheet = {
    updateDimensionProperties: jest.fn(),
    loadCells: jest.fn(),
    getCell: () => cell,
    saveUpdatedCells: jest.fn(),
  };
  const addSheet = jest.fn(async () => sheet);
  Object.assign(google, { addSheet });
  delete google.sheetsByTitle.Utenti;
  await prepareWorksheets(google);
  expect(addSheet).toHaveBeenCalledTimes(1);
  expect(addSheet).toHaveBeenCalledWith(expect.objectContaining({ title: 'Utenti', index: 1 }));
  expect(sheet.updateDimensionProperties).toHaveBeenCalledTimes(6);
  expect(cell).toEqual({ textFormat: { bold: true } });
});
