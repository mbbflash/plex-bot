import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { prepareSheets, requiredHeaders, validatedPlan } from '../scripts/production-sheets';

const historical = {
  id: 'tt1234567',
  madeby: 'legacy',
  users: '123',
  timestamp: '2026-01-01',
  status: 'completata',
  season: '',
  chat_id: '-100123',
  msg_id: '10',
};

describe('production Sheet preparation', () => {
  beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('preserves historical cells and assigns reproducible instance IDs', () => {
    const result = validatedPlan([historical]);
    expect(result[0]).toEqual({ ...historical, request_id: expect.any(String) });
    expect(validatedPlan(result)).toEqual(result);
  });

  it('rejects ambiguous open instances rather than merging history', () => {
    const open = { ...historical, status: '' };
    expect(() => validatedPlan([open, { ...open, msg_id: '11' }])).toThrow('reconciliation');
  });

  it('rejects malformed history', () => {
    expect(() => validatedPlan([{ ...historical, id: 'invalid' }])).toThrow('reconciliation');
  });

  it('does not write headers or IDs if a concurrent edit changes the snapshot', async () => {
    const sheet = {
      headerValues: Object.keys(historical),
      columnCount: 26,
      loadHeaderRow: jest.fn(),
      duplicate: jest.fn().mockResolvedValue({ sheetId: 99 }),
      setHeaderRow: jest.fn(),
      loadCells: jest.fn(),
      saveUpdatedCells: jest.fn(),
      getRows: jest
        .fn()
        .mockResolvedValueOnce([{ rowNumber: 2, toObject: () => historical }])
        .mockResolvedValueOnce([
          { rowNumber: 2, toObject: () => ({ ...historical, status: 'attesa' }) },
        ]),
    };
    const doc = { loadInfo: jest.fn(), sheetsById: { 0: sheet }, sheetCount: 1 };
    await expect(prepareSheets(doc as unknown as GoogleSpreadsheet)).rejects.toThrow('changed');
    expect(sheet.duplicate).toHaveBeenCalled();
    expect(sheet.setHeaderRow).not.toHaveBeenCalled();
    expect(sheet.saveUpdatedCells).not.toHaveBeenCalled();
  });

  it('adds only missing headers and IDs, retaining an original backup', async () => {
    const record: Record<string, string> = { ...historical };
    const cell = { value: '' };
    const sheet = {
      headerValues: Object.keys(historical),
      columnCount: 26,
      loadHeaderRow: jest.fn(),
      duplicate: jest.fn().mockResolvedValue({ sheetId: 99 }),
      setHeaderRow: jest.fn(),
      loadCells: jest.fn(),
      getCell: jest.fn(() => cell),
      getRows: jest.fn(async () => [{ rowNumber: 2, toObject: () => ({ ...record }) }]),
      saveUpdatedCells: jest.fn(async () => {
        record.request_id = cell.value;
      }),
    };
    const doc = {
      loadInfo: jest.fn(),
      sheetsById: { 0: sheet },
      sheetCount: 1,
      sheetsByTitle: {},
      addSheet: jest.fn().mockResolvedValue({
        loadHeaderRow: jest.fn(),
        headerValues: ['token', 'chat_id', 'expires_at', 'payload'],
      }),
    };
    await prepareSheets(doc as unknown as GoogleSpreadsheet);
    expect(sheet.setHeaderRow).toHaveBeenCalledWith([
      ...Object.keys(historical),
      ...requiredHeaders,
    ]);
    expect(record).toEqual({ ...historical, request_id: expect.any(String) });
    expect(sheet.getCell).toHaveBeenCalledWith(1, Object.keys(historical).length + 4);
    expect(doc.addSheet).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'season_contexts' })
    );
  });
});
