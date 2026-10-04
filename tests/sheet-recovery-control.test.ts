import type { GoogleSpreadsheet } from 'google-spreadsheet';
import {
  prepareRecoveryControl,
  recoveryControlHeaders,
  SheetRecoveryStateStore,
} from '../src/infrastructure/sheet-recovery-control';

const setup = (present = true) => {
  const records: Record<string, string>[] = present
    ? [{ key: 'recovery', mode: 'normal', started_at: '0', last_tick_at: '0' }]
    : [];
  const save = jest.fn();
  const sheet = {
    headerValues: recoveryControlHeaders,
    loadHeaderRow: jest.fn(),
    getRows: jest.fn(async () =>
      records.map((record) => ({
        get: (key: string) => record[key],
        toObject: () => ({ ...record }),
        set: (key: string, value: string) => {
          record[key] = value;
        },
        save,
      }))
    ),
    addRow: jest.fn(async (record: Record<string, string>) => {
      records.push(record);
    }),
  };
  const sheetsByTitle: Record<string, typeof sheet> = present ? { bot_control: sheet } : {};
  const doc = {
    loadInfo: jest.fn(),
    sheetsByTitle,
    addSheet: jest.fn(async () => {
      sheetsByTitle.bot_control = sheet;
      return sheet;
    }),
  };
  return { doc: doc as unknown as GoogleSpreadsheet, records, sheet, save, addSheet: doc.addSheet };
};

it('prepares missing storage idempotently with normal mode without touching request history', async () => {
  const test = setup(false);
  await prepareRecoveryControl(test.doc);
  await prepareRecoveryControl(test.doc);
  expect(test.addSheet).toHaveBeenCalledTimes(1);
  expect(test.sheet.addRow).toHaveBeenCalledTimes(1);
  expect(await new SheetRecoveryStateStore(test.doc).read()).toEqual({
    mode: 'normal',
    startedAt: 0,
    lastTickAt: 0,
  });
});

it('preserves active state across preparation and adapter recreation', async () => {
  const test = setup();
  await new SheetRecoveryStateStore(test.doc).write({
    mode: 'fast',
    startedAt: 1000,
    lastTickAt: 2000,
  });
  await prepareRecoveryControl(test.doc);
  expect(await new SheetRecoveryStateStore(test.doc).read()).toEqual({
    mode: 'fast',
    startedAt: 1000,
    lastTickAt: 2000,
  });
  expect(test.save).toHaveBeenCalledTimes(1);
  expect(test.sheet.addRow).not.toHaveBeenCalled();
});

it('rejects duplicate control rows without overwriting them', async () => {
  const test = setup();
  test.records.push({ ...test.records[0] });
  await expect(
    new SheetRecoveryStateStore(test.doc).write({ mode: 'fast', startedAt: 100, lastTickAt: 0 })
  ).rejects.toThrow('ambiguous');
  expect(test.save).not.toHaveBeenCalled();
});

it('fails closed on malformed stored state', async () => {
  const test = setup();
  test.records[0].mode = 'invalid';
  await expect(prepareRecoveryControl(test.doc)).rejects.toThrow('Invalid');
  expect(test.sheet.addRow).not.toHaveBeenCalled();
});
jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));
