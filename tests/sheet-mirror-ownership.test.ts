import { prepareWorksheets, SheetMirror } from '../src/infrastructure/sheet-mirror';
import { copySheets } from './support/copy-sheets';
import { memoryDatabase } from './support/memory-database';

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

it('never touches the spreadsheet of another bot', async () => {
  const { database } = memoryDatabase();
  const sheets = copySheets({ requests: [{ request_id: 'live', id: 'tt1', users: '7' }] });
  const mirror = new SheetMirror(database, () => sheets.google);
  expect(await mirror.copyAll()).toBe(false);
  await database.table('requests').addRow({ request_id: 'mine', id: 'tt2', users: '8' });
  expect(await mirror.copyAll()).toBe(false);
  expect(sheets.writes).not.toHaveBeenCalled();
  expect(sheets.data.requests).toHaveLength(1);
});

it('completes a new spreadsheet without rewriting headers after a network error', async () => {
  const { google } = copySheets();
  const addSheet = jest.fn();
  const setHeaderRow = jest.fn();
  const loadHeaderRow = jest.fn().mockRejectedValue(new Error('No values in the header row - x'));
  Object.assign(google, { addSheet });
  Object.assign(google.sheetsById[0], { loadHeaderRow, setHeaderRow });
  delete google.sheetsByTitle.bot_users;
  await prepareWorksheets(google);
  expect(setHeaderRow).toHaveBeenCalledTimes(1);
  expect(addSheet).toHaveBeenCalledWith(expect.objectContaining({ title: 'bot_users' }));

  loadHeaderRow.mockRejectedValue(new Error('network'));
  await expect(prepareWorksheets(google)).rejects.toThrow('network');
  expect(setHeaderRow).toHaveBeenCalledTimes(1);
});
