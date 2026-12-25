import type { BotDatabase } from './bot-database';
import {
  parseRecoveryPanelReference,
  type RecoveryPanelReference,
  type RecoveryPanelStore,
} from '../domain/recovery-panel';
import { serializeMutation } from '../domain/serial-queue';

const panelRow = async (database: BotDatabase) => {
  const rows = await database.table('bot_panels').getRows();
  const row = rows.find((item) => item.get('key') === 'recovery');
  if (!row) {
    throw new Error('Missing recovery panel');
  }
  return row;
};

export const prepareRecoveryPanel = async (database: BotDatabase): Promise<void> => {
  const table = database.table('bot_panels');
  if (!(await table.getRows()).some((row) => row.get('key') === 'recovery')) {
    await table.addRow({ key: 'recovery', chat_id: '', message_id: '' });
  }
  await new SqlRecoveryPanelStore(database).read();
};

export class SqlRecoveryPanelStore implements RecoveryPanelStore {
  constructor(private readonly database: BotDatabase) {}

  async read(): Promise<RecoveryPanelReference | undefined> {
    return parseRecoveryPanelReference((await panelRow(this.database)).toObject());
  }

  async write(reference: RecoveryPanelReference): Promise<void> {
    const values = { chat_id: reference.chatId, message_id: String(reference.messageId) };
    if (!parseRecoveryPanelReference(values)) {
      throw new Error('Missing recovery panel reference');
    }
    await serializeMutation(async () => {
      const row = await panelRow(this.database);
      row.assign(values);
      await row.save();
    });
  }
}
