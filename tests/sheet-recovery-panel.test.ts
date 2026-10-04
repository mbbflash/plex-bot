jest.mock('../src/infrastructure/google-document', () => ({ createDocument: jest.fn() }));
import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { parseRecoveryPanelReference } from '../src/domain/recovery-panel';
import {
  prepareRecoveryPanel,
  recoveryPanelHeaders,
  SheetRecoveryPanelStore,
} from '../src/infrastructure/sheet-recovery-panel';

const setup = (present = true) => {
  const records: Record<string, string>[] = present
    ? [{ key: 'recovery', chat_id: '', message_id: '' }]
    : [];
  const save = jest.fn();
  const sheet = {
    headerValues: recoveryPanelHeaders,
    loadHeaderRow: jest.fn(),
    getRows: jest.fn(async () =>
      records.map((data) => ({
        get: (key: string) => data[key],
        toObject: () => ({ ...data }),
        set: (key: string, value: string) => {
          data[key] = value;
        },
        save,
      }))
    ),
    addRow: jest.fn(async (data: Record<string, string>) => {
      records.push(data);
    }),
  };
  const sheetsByTitle: Record<string, typeof sheet> = present ? { bot_panels: sheet } : {};
  const doc = {
    sheetsByTitle,
    loadInfo: jest.fn(),
    addSheet: jest.fn(async () => {
      sheetsByTitle.bot_panels = sheet;
      return sheet;
    }),
  };
  return { doc: doc as unknown as GoogleSpreadsheet, records, sheet, save, addSheet: doc.addSheet };
};

it('prepares only panel storage idempotently and preserves its saved reference', async () => {
  const test = setup(false);
  await prepareRecoveryPanel(test.doc);
  expect(await new SheetRecoveryPanelStore(test.doc).read()).toBeUndefined();
  await new SheetRecoveryPanelStore(test.doc).write({ chatId: '-100', messageId: 12 });
  await prepareRecoveryPanel(test.doc);
  expect(await new SheetRecoveryPanelStore(test.doc).read()).toEqual({
    chatId: '-100',
    messageId: 12,
  });
  expect(test.addSheet).toHaveBeenCalledTimes(1);
  expect(test.addSheet).toHaveBeenCalledWith({
    title: 'bot_panels',
    headerValues: recoveryPanelHeaders,
  });
  expect(test.sheet.addRow).toHaveBeenCalledTimes(1);
  expect(test.save).toHaveBeenCalledTimes(1);
});

it('fails closed on duplicate panel rows without overwriting them', async () => {
  const test = setup();
  test.records.push({ ...test.records[0] });
  await expect(prepareRecoveryPanel(test.doc)).rejects.toThrow('ambiguous');
  await expect(
    new SheetRecoveryPanelStore(test.doc).write({ chatId: '-100', messageId: 12 })
  ).rejects.toThrow('ambiguous');
  expect(test.save).not.toHaveBeenCalled();
});

it('rejects incompatible headers and partial persisted references', async () => {
  const test = setup();
  test.sheet.headerValues = ['key'];
  await expect(prepareRecoveryPanel(test.doc)).rejects.toThrow();
  const partial = setup();
  partial.records[0].chat_id = '-100';
  await expect(prepareRecoveryPanel(partial.doc)).rejects.toThrow('Invalid');
  expect(partial.sheet.addRow).not.toHaveBeenCalled();
});

it.each([
  { chat_id: '-100', message_id: '0' },
  { chat_id: '0', message_id: '12' },
  { chat_id: '@other', message_id: '12' },
  { chat_id: '-100', message_id: '1.5' },
  { chat_id: '-100', message_id: '9007199254740993' },
])('rejects invalid reference %j', (data) => {
  expect(() => parseRecoveryPanelReference(data)).toThrow('Invalid');
});
