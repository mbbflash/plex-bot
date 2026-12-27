import type { BotDatabase } from './bot-database';
import {
  initialRecoveryState,
  parseRecoveryState,
  type RecoveryState,
  type RecoveryStateStore,
} from '../domain/recovery-control';
import { serializeMutation } from '../domain/serial-queue';

const record = (state: RecoveryState) => ({
  key: 'recovery',
  mode: state.mode,
  started_at: String(state.startedAt),
  last_tick_at: String(state.lastTickAt),
});

const controlRow = async (database: BotDatabase) => {
  const rows = await database.table('bot_control').getRows();
  const row = rows.find((item) => item.get('key') === 'recovery');
  if (!row) {
    throw new Error('Missing recovery control');
  }
  return row;
};

export const prepareRecoveryControl = async (database: BotDatabase): Promise<void> => {
  const table = database.table('bot_control');
  if (!(await table.getRows()).some((row) => row.get('key') === 'recovery')) {
    await table.addRow(record(initialRecoveryState()));
  }
  await new SqlRecoveryStateStore(database).read();
};

export class SqlRecoveryStateStore implements RecoveryStateStore {
  constructor(private readonly database: BotDatabase) {}

  async read(): Promise<RecoveryState> {
    return parseRecoveryState((await controlRow(this.database)).toObject());
  }

  async write(state: RecoveryState): Promise<void> {
    const values = record(state);
    parseRecoveryState(values);
    await serializeMutation(async () => {
      const row = await controlRow(this.database);
      row.assign(values);
      await row.save();
    });
  }
}
