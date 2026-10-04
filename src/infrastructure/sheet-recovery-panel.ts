import type { GoogleSpreadsheet } from 'google-spreadsheet';
import {
  parseRecoveryPanelReference,
  type RecoveryPanelReference,
  type RecoveryPanelStore,
} from '../domain/recovery-panel';
import { serializeSheetMutation } from '../domain/serial-queue';
import { createDocument } from './google-document';
import { requireSheetHeaders } from './sheet-season-contexts';

export const recoveryPanelHeaders = ['key', 'chat_id', 'message_id'];

const panelSheet = async (doc: GoogleSpreadsheet) => {
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle.bot_panels;
  if (!sheet) {
    throw new Error('Prepare bot_panels before release');
  }
  await sheet.loadHeaderRow();
  requireSheetHeaders(sheet, recoveryPanelHeaders);
  return sheet;
};

const panelRow = async (doc: GoogleSpreadsheet) => {
  const rows = (await (await panelSheet(doc)).getRows()).filter(
    (row) => row.get('key') === 'recovery'
  );
  if (rows.length !== 1) {
    throw new Error('Missing or ambiguous recovery panel');
  }
  return rows[0];
};

export const prepareRecoveryPanel = async (doc: GoogleSpreadsheet): Promise<void> => {
  await doc.loadInfo();
  if (!doc.sheetsByTitle.bot_panels) {
    await doc.addSheet({ title: 'bot_panels', headerValues: recoveryPanelHeaders });
  }
  const sheet = await panelSheet(doc);
  if (!(await sheet.getRows()).some((row) => row.get('key') === 'recovery')) {
    await sheet.addRow({ key: 'recovery', chat_id: '', message_id: '' });
  }
  await new SheetRecoveryPanelStore(doc).read();
};

export class SheetRecoveryPanelStore implements RecoveryPanelStore {
  constructor(private readonly doc = createDocument()) {}

  async read(): Promise<RecoveryPanelReference | undefined> {
    return parseRecoveryPanelReference((await panelRow(this.doc)).toObject());
  }

  async write(reference: RecoveryPanelReference): Promise<void> {
    const values = { chat_id: reference.chatId, message_id: String(reference.messageId) };
    if (!parseRecoveryPanelReference(values)) {
      throw new Error('Missing recovery panel reference');
    }
    await serializeSheetMutation(async () => {
      const row = await panelRow(this.doc);
      row.set('chat_id', values.chat_id);
      row.set('message_id', values.message_id);
      await row.save();
    });
  }
}
