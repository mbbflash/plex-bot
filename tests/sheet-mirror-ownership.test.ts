import { SheetMirror } from '../src/infrastructure/sheet-mirror';
import { copySheets } from './support/copy-sheets';
import { dynamoMemory } from './support/dynamo-memory';

beforeEach(() => {
  jest.spyOn(process.stdout, 'write').mockReturnValue(true);
  jest.spyOn(console, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

it('never touches the spreadsheet of another bot', async () => {
  const { database } = dynamoMemory();
  const sheets = copySheets({ requests: [{ request_id: 'live', id: 'tt1', users: '7' }] });
  const mirror = new SheetMirror(database, () => sheets.google);
  await expect(mirror.prepare()).rejects.toThrow('another database');
  expect(await mirror.copyAll()).toBe(false);
  await database.insert('requests', { request_id: 'mine', id: 'tt2', users: '8' });
  expect(await mirror.copyAll()).toBe(false);
  expect(sheets.writes).not.toHaveBeenCalled();
  expect(sheets.data.requests).toHaveLength(1);
});

it('completes a new spreadsheet without rewriting headers after a network error', async () => {
  const { database } = dynamoMemory();
  const { google } = copySheets();
  const addSheet = jest.fn();
  const setHeaderRow = jest.fn();
  const loadHeaderRow = jest.fn().mockRejectedValue(new Error('No values in the header row - x'));
  Object.assign(google, { addSheet });
  Object.assign(google.sheetsById[0], { loadHeaderRow, setHeaderRow });
  delete google.sheetsByTitle.bot_users;
  const mirror = new SheetMirror(database, () => google);
  await mirror.prepare();
  expect(setHeaderRow).toHaveBeenCalledTimes(1);
  expect(addSheet).toHaveBeenCalledWith(expect.objectContaining({ title: 'bot_users' }));

  loadHeaderRow.mockRejectedValue(new Error('network'));
  await expect(mirror.prepare()).rejects.toThrow('network');
  expect(setHeaderRow).toHaveBeenCalledTimes(1);
});
