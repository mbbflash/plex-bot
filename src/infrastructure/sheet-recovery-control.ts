import type { GoogleSpreadsheet } from 'google-spreadsheet';
import {
  initialRecoveryState,
  parseRecoveryState,
  type RecoveryState,
  type RecoveryStateStore,
} from '../domain/recovery-control';
import { serializeSheetMutation } from '../domain/serial-queue';
import { createDocument } from './google-document';
import { requireSheetHeaders } from './sheet-season-contexts';

export const recoveryControlHeaders = ['key', 'mode', 'started_at', 'last_tick_at'];
const record = (state: RecoveryState) => ({
  key: 'recovery',
  mode: state.mode,
  started_at: String(state.startedAt),
  last_tick_at: String(state.lastTickAt),
});

const controlSheet = async (doc: GoogleSpreadsheet) => {
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle.bot_control;
  if (!sheet) {
    throw new Error('Prepare bot_control before release');
  }
  await sheet.loadHeaderRow();
  requireSheetHeaders(sheet, recoveryControlHeaders);
  return sheet;
};

const controlRow = async (doc: GoogleSpreadsheet) => {
  const rows = (await (await controlSheet(doc)).getRows()).filter(
    (row) => row.get('key') === 'recovery'
  );
  if (rows.length !== 1) {
    throw new Error('Missing or ambiguous recovery control');
  }
  return rows[0];
};

export const prepareRecoveryControl = async (doc: GoogleSpreadsheet): Promise<void> => {
  await doc.loadInfo();
  if (!doc.sheetsByTitle.bot_control) {
    await doc.addSheet({ title: 'bot_control', headerValues: recoveryControlHeaders });
  }
  const sheet = await controlSheet(doc);
  const rows = (await sheet.getRows()).filter((row) => row.get('key') === 'recovery');
  if (!rows.length) {
    await sheet.addRow(record(initialRecoveryState()));
  }
  await new SheetRecoveryStateStore(doc).read();
};

export class SheetRecoveryStateStore implements RecoveryStateStore {
  constructor(private readonly doc = createDocument()) {}

  async read(): Promise<RecoveryState> {
    return parseRecoveryState((await controlRow(this.doc)).toObject());
  }

  async write(state: RecoveryState): Promise<void> {
    const values = record(state);
    parseRecoveryState(values);
    await serializeSheetMutation(async () => {
      const row = await controlRow(this.doc);
      for (const [key, value] of Object.entries(values)) {
        row.set(key, value);
      }
      await row.save();
    });
  }
}
